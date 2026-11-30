import { ALL_DAILY_SOCIAL_FEEDS } from './calendar.js';
import type { ContentPillar, PersonaConfig, TrendItem } from './types.js';

const DEFAULT_TIMEOUT_MS = 10_000;
const USER_AGENT =
  'Mozilla/5.0 (compatible; SocialAutopilot/1.0; +https://github.com/social-autopilot)';
const REDDIT_USER_AGENT = 'node:social-autopilot:1.0.0 (by /u/social_autopilot_reader)';

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#39;/g, "'");
}

export function cleanText(input: string, maxLen = 280): string {
  const decoded = decodeHtmlEntities(input)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (decoded.length <= maxLen) return decoded;
  return `${decoded.slice(0, maxLen - 1).trimEnd()}…`;
}

function extractTag(block: string, tagName: string): string {
  const escaped = tagName.replace(':', '\\:');
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'));
  return match ? match[1].trim() : '';
}

function extractAtomLink(block: string): string {
  const altMatch = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (altMatch) return decodeHtmlEntities(altMatch[1].trim());
  const hrefMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (hrefMatch) return decodeHtmlEntities(hrefMatch[1].trim());
  return cleanText(extractTag(block, 'link'), 500);
}

export function parseRssOrAtomFeed(
  xml: string,
  sourceName: string,
  sourceType: 'google-trends' | 'rss' = 'rss',
  limit = 8
): TrendItem[] {
  const items: TrendItem[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const entryMatches = itemMatches.length === 0 ? (xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? []) : [];
  const blocks = itemMatches.length > 0 ? itemMatches : entryMatches;

  for (const block of blocks.slice(0, limit)) {
    const title = cleanText(extractTag(block, 'title'), 200);
    if (!title) continue;

    let url =
      itemMatches.length > 0
        ? cleanText(extractTag(block, 'link'), 500) || extractAtomLink(block)
        : extractAtomLink(block);

    let summary =
      cleanText(extractTag(block, 'description'), 280) ||
      cleanText(extractTag(block, 'summary'), 280) ||
      cleanText(extractTag(block, 'content'), 280);

    if (sourceType === 'google-trends') {
      const traffic = cleanText(extractTag(block, 'ht:approx_traffic'), 40);
      const newsTitle = cleanText(extractTag(block, 'ht:news_item_title'), 200);
      const newsUrl = cleanText(extractTag(block, 'ht:news_item_url'), 500);
      if (newsUrl) url = newsUrl;
      const parts = [
        traffic ? `Search volume: ${traffic}` : '',
        newsTitle ? `Top headline: ${newsTitle}` : '',
        summary,
      ].filter(Boolean);
      summary = cleanText(parts.join(' | '), 280);
    }

    const publishedAt =
      cleanText(extractTag(block, 'pubDate'), 80) ||
      cleanText(extractTag(block, 'updated'), 80) ||
      cleanText(extractTag(block, 'published'), 80) ||
      undefined;

    items.push({
      id: `${sourceType}:${url || title}`,
      title,
      url: url || `https://trends.google.com/trending?geo=IN`,
      source: sourceName,
      sourceType,
      summary: summary || title,
      publishedAt,
    });
  }

  return items;
}

async function fetchWithTimeout(url: string, headers: Record<string, string> = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/xml, application/atom+xml, application/json, text/xml, */*',
        ...headers,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGoogleTrends(geo: string): Promise<TrendItem[]> {
  const url = `https://trends.google.com/trending/rss?geo=${encodeURIComponent(geo || 'IN')}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`Google Trends RSS HTTP ${res.status}`);
  const xml = await res.text();
  return parseRssOrAtomFeed(xml, `Google Trends (${geo})`, 'google-trends', 8);
}

interface RedditListing {
  data?: {
    children?: Array<{
      data?: {
        id?: string;
        title?: string;
        permalink?: string;
        url?: string;
        selftext?: string;
        score?: number;
        num_comments?: number;
        stickied?: boolean;
        created_utc?: number;
      };
    }>;
  };
}

async function fetchSubredditTrends(subreddit: string): Promise<TrendItem[]> {
  const cleanSub = subreddit.replace(/^r\//i, '').trim();
  const url = `https://www.reddit.com/r/${encodeURIComponent(cleanSub)}/hot.json?limit=8&raw_json=1`;
  const res = await fetchWithTimeout(url, {
    'User-Agent': REDDIT_USER_AGENT,
    Accept: 'application/json',
  });
  if (!res.ok) throw new Error(`Reddit r/${cleanSub} HTTP ${res.status}`);
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('json')) {
    throw new Error(`Reddit r/${cleanSub} blocked anonymous JSON access`);
  }
  const json = (await res.json()) as RedditListing;
  const children = json.data?.children ?? [];

  const items: TrendItem[] = [];
  for (const child of children) {
    const post = child.data;
    if (!post || post.stickied || !post.title) continue;
    const permalink = post.permalink ? `https://www.reddit.com${post.permalink}` : post.url ?? '';
    const snippet = post.selftext
      ? cleanText(post.selftext, 240)
      : `Upvotes: ${post.score ?? 0}, Comments: ${post.num_comments ?? 0}`;
    items.push({
      id: `reddit:${post.id ?? permalink}`,
      title: cleanText(post.title, 200),
      url: permalink,
      source: `Reddit r/${cleanSub}`,
      sourceType: 'reddit',
      summary: snippet,
      engagementScore: (post.score ?? 0) + (post.num_comments ?? 0) * 2,
      publishedAt: post.created_utc ? new Date(post.created_utc * 1000).toISOString() : undefined,
    });
    if (items.length >= 5) break;
  }

  return items;
}

interface HackerNewsItem {
  id?: number;
  title?: string;
  url?: string;
  score?: number;
  descendants?: number;
  time?: number;
}

async function fetchHackerNewsTrends(): Promise<TrendItem[]> {
  const idsRes = await fetchWithTimeout('https://hacker-news.firebaseio.com/v0/topstories.json', {
    Accept: 'application/json',
  });
  if (!idsRes.ok) throw new Error(`Hacker News HTTP ${idsRes.status}`);
  const ids = ((await idsRes.json()) as number[]).slice(0, 10);

  const settled = await Promise.allSettled(
    ids.map(async (id) => {
      const res = await fetchWithTimeout(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {
        Accept: 'application/json',
      });
      if (!res.ok) return null;
      return (await res.json()) as HackerNewsItem;
    })
  );

  const items: TrendItem[] = [];
  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    const story = result.value;
    if (!story?.title) continue;
    const url = story.url || `https://news.ycombinator.com/item?id=${story.id}`;
    items.push({
      id: `hn:${story.id}`,
      title: cleanText(story.title, 200),
      url,
      source: 'Hacker News',
      sourceType: 'hacker-news',
      summary: `HN Points: ${story.score ?? 0} | Comments: ${story.descendants ?? 0}`,
      engagementScore: (story.score ?? 0) + (story.descendants ?? 0) * 2,
      publishedAt: story.time ? new Date(story.time * 1000).toISOString() : undefined,
    });
  }

  return items;
}

function getHostnameLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host === 'feeds.feedburner.com') {
      const slug = parsed.pathname.replace(/^\/+|\/+$/g, '');
      return slug || host;
    }
    if (host === 'news.google.com') {
      const q = parsed.searchParams.get('q');
      if (q) return `Google News (${q.replace(/\s*when:\S+/gi, '').trim().slice(0, 32)})`;
    }
    return host;
  } catch {
    return 'RSS Feed';
  }
}

async function fetchCustomRss(feedUrl: string): Promise<TrendItem[]> {
  const res = await fetchWithTimeout(feedUrl);
  if (!res.ok) throw new Error(`RSS ${feedUrl} HTTP ${res.status}`);
  const xml = await res.text();
  return parseRssOrAtomFeed(xml, getHostnameLabel(feedUrl), 'rss', 6);
}

export function normalizeTrendKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/https?:\/\/(www\.)?/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export async function fetchAllTrends(
  config: PersonaConfig,
  pillar?: ContentPillar
): Promise<{
  trends: TrendItem[];
  sourceSummary: Array<{ source: string; count: number; error?: string }>;
}> {
  const tasks: Array<{ label: string; promise: Promise<TrendItem[]> }> = [];

  // Visit ALL live social media sites every single day, keeping today's pillar feeds first in priority order
  const rssList = pillar
    ? Array.from(new Set([...pillar.rssFeeds, ...ALL_DAILY_SOCIAL_FEEDS, ...config.rssFeeds]))
    : Array.from(new Set([...config.rssFeeds, ...ALL_DAILY_SOCIAL_FEEDS]));
  const useGoogleTrends = pillar ? pillar.includeGoogleTrends : config.includeGoogleTrends;
  const useHackerNews = pillar ? false : config.includeHackerNews;

  for (const feedUrl of rssList) {
    tasks.push({
      label: getHostnameLabel(feedUrl),
      promise: fetchCustomRss(feedUrl),
    });
  }

  if (useGoogleTrends) {
    tasks.push({
      label: `Google Trends (${config.geo})`,
      promise: fetchGoogleTrends(config.geo),
    });
  }

  if (!pillar) {
    for (const sub of config.subreddits) {
      tasks.push({
        label: `r/${sub}`,
        promise: fetchSubredditTrends(sub),
      });
    }
  }

  if (useHackerNews) {
    tasks.push({
      label: 'Hacker News',
      promise: fetchHackerNewsTrends(),
    });
  }

  const settled = await Promise.allSettled(tasks.map((t) => t.promise));

  const buckets: TrendItem[][] = [];
  const sourceSummary: Array<{ source: string; count: number; error?: string }> = [];

  settled.forEach((result, idx) => {
    const label = tasks[idx].label;
    if (result.status === 'fulfilled') {
      buckets.push(result.value);
      sourceSummary.push({ source: label, count: result.value.length });
    } else {
      const msg = result.reason instanceof Error ? result.reason.message : String(result.reason);
      sourceSummary.push({ source: label, count: 0, error: msg });
    }
  });

  // Round-robin merge so every source is evenly represented in the top candidates sent to Gemini
  const merged: TrendItem[] = [];
  const seenKeys = new Set<string>();
  const maxDepth = Math.max(0, ...buckets.map((b) => b.length));

  for (let depth = 0; depth < maxDepth; depth++) {
    for (const bucket of buckets) {
      const item = bucket[depth];
      if (!item) continue;
      const titleKey = normalizeTrendKey(item.title);
      const urlKey = normalizeTrendKey(item.url);
      if (seenKeys.has(titleKey) || (urlKey && seenKeys.has(urlKey))) continue;
      seenKeys.add(titleKey);
      if (urlKey) seenKeys.add(urlKey);
      merged.push(item);
    }
  }

  return { trends: merged, sourceSummary };
}
