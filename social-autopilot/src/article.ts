import { decodeHtmlEntities } from './trends.js';
import type { TrendItem } from './types.js';

const ARTICLE_TIMEOUT_MS = 6_000;
const MAX_ARTICLE_CHARS = 1_400;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export function extractReadableArticleText(html: string, maxChars = MAX_ARTICLE_CHARS): string {
  // Strip non-content sections first
  const cleaned = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header\b[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside\b[\s\S]*?<\/aside>/gi, ' ');

  // Prefer <article> or <main> block if present
  const articleMatch = cleaned.match(/<article\b[\s\S]*?<\/article>/i);
  const mainMatch = !articleMatch ? cleaned.match(/<main\b[\s\S]*?<\/main>/i) : null;
  const scope = articleMatch?.[0] ?? mainMatch?.[0] ?? cleaned;

  const paragraphs = scope.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) ?? [];
  const useful: string[] = [];

  for (const p of paragraphs) {
    const text = decodeHtmlEntities(p)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    // Skip tiny nav/cookie/copyright lines
    if (text.length < 45) continue;
    if (/cookie|subscribe|newsletter|all rights reserved|sign up|privacy policy/i.test(text) && text.length < 140) {
      continue;
    }
    useful.push(text);
    if (useful.join('\n').length >= maxChars) break;
  }

  const joined = useful.join('\n').trim();
  if (joined.length <= maxChars) return joined;
  return `${joined.slice(0, maxChars - 1).trimEnd()}…`;
}

function shouldFetchFullArticle(item: TrendItem): boolean {
  if (item.articleText) return false;
  if (!item.url || !item.url.startsWith('http')) return false;
  // Skip Google News redirect stubs, Trends landing URLs, and direct Instagram profile links
  if (/news\.google\.com|trends\.google\.com|instagram\.com/i.test(item.url)) return false;
  return true;
}

async function fetchArticleExcerpt(url: string): Promise<string | undefined> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ARTICLE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
    });
    if (!res.ok) return undefined;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('html')) return undefined;
    const html = await res.text();
    const extracted = extractReadableArticleText(html);
    return extracted.length >= 160 ? extracted : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export async function enrichTopTrendsWithArticles(
  trends: TrendItem[],
  maxToFetch = 6
): Promise<{ trends: TrendItem[]; enrichedCount: number }> {
  const targets = trends.filter(shouldFetchFullArticle).slice(0, maxToFetch);
  if (targets.length === 0) {
    return { trends, enrichedCount: 0 };
  }

  const results = await Promise.allSettled(
    targets.map(async (item) => ({
      id: item.id,
      excerpt: await fetchArticleExcerpt(item.url),
    }))
  );

  const excerptById = new Map<string, string>();
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value.excerpt) {
      excerptById.set(r.value.id, r.value.excerpt);
    }
  }

  const enriched = trends.map((item) => {
    const excerpt = excerptById.get(item.id);
    return excerpt ? { ...item, articleText: excerpt } : item;
  });

  return { trends: enriched, enrichedCount: excerptById.size };
}
