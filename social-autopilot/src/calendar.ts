import fs from 'node:fs/promises';
import path from 'node:path';
import { PROJECT_ROOT } from './persona.js';
import type { ChannelEntry, ContentPillar, PillarId, RunHistoryEntry, TrendItem } from './types.js';

export const DEFAULT_CHANNELS_PATH = path.join(PROJECT_ROOT, 'channels.md');

// Live-verified free social media, Reels, brand campaign, creator & viral trend RSS feeds
export const SOCIAL_FEEDS = {
  socialSamosa: 'https://feeds.feedburner.com/SocialSamosa',
  marketingDive: 'https://www.marketingdive.com/feeds/news/',
  socialMediaToday: 'https://www.socialmediatoday.com/feeds/news/',
  buffer: 'https://buffer.com/resources/rss/',
  socialMediaExaminer: 'https://www.socialmediaexaminer.com/feed/',
  tubefilter: 'https://www.tubefilter.com/feed/',
  knowYourMeme: 'https://knowyourmeme.com/newsfeed.rss',
  gnIgCampaignsIn:
    'https://news.google.com/rss/search?q=Instagram+brand+campaign+India+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
  gnSocialGrowth:
    'https://news.google.com/rss/search?q=brand+viral+social+media+growth+strategy+Instagram+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
  gnReelsFormats:
    'https://news.google.com/rss/search?q=Instagram+Reels+trending+format+hooks+when:30d&hl=en-IN&gl=IN&ceid=IN:en',
  gnCreatorGrowth:
    'https://news.google.com/rss/search?q=Instagram+creator+followers+growth+strategy+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
  gnBreakoutPlayers:
    'https://news.google.com/rss/search?q=new+brand+OR+creator+went+viral+Instagram+fast+growth+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
  gnViralMemesIn:
    'https://news.google.com/rss/search?q=viral+Instagram+reel+meme+trend+India+when:7d&hl=en-IN&gl=IN&ceid=IN:en',
} as const;

export const ALL_DAILY_SOCIAL_FEEDS: string[] = [
  SOCIAL_FEEDS.socialSamosa,
  SOCIAL_FEEDS.buffer,
  SOCIAL_FEEDS.socialMediaToday,
  SOCIAL_FEEDS.socialMediaExaminer,
  SOCIAL_FEEDS.tubefilter,
  SOCIAL_FEEDS.marketingDive,
  SOCIAL_FEEDS.knowYourMeme,
  SOCIAL_FEEDS.gnBreakoutPlayers,
  SOCIAL_FEEDS.gnIgCampaignsIn,
  SOCIAL_FEEDS.gnSocialGrowth,
  SOCIAL_FEEDS.gnReelsFormats,
  SOCIAL_FEEDS.gnCreatorGrowth,
  SOCIAL_FEEDS.gnViralMemesIn,
];

export const WEEKLY_PILLARS: ContentPillar[] = [
  {
    id: 'weekly-social-recap',
    dayOfWeek: 0,
    dayName: 'Sunday',
    label: 'Weekly Social Media Update',
    goal: 'Give a fast 60-second recap of the biggest Instagram, Reels, and social media updates from this week.',
    rssFeeds: [
      SOCIAL_FEEDS.socialMediaToday,
      SOCIAL_FEEDS.buffer,
      SOCIAL_FEEDS.socialSamosa,
      SOCIAL_FEEDS.socialMediaExaminer,
      SOCIAL_FEEDS.tubefilter,
    ],
    includeGoogleTrends: false,
    promptBlueprint: `PILLAR FORMAT — SUNDAY: WEEKLY SOCIAL MEDIA UPDATE (60-SECOND RECAP)
- Pick the main anchor story (selectedTrendIndex) AND pull 2–3 other fresh social media / Instagram / Reels updates from the list above so followers stay up to date just by following you.
- Structure:
  1. Simple 1-line hook (e.g., "Missed social media news this week? Here is what actually matters:")
  2. 3 short numbered takeaways (1–2 lines each) covering real Instagram/Reels/platform/brand updates from the list.
  3. End with 1 simple thing social media managers should try on Monday morning.`,
  },
  {
    id: 'big-brand-ig-campaign',
    dayOfWeek: 1,
    dayName: 'Monday',
    label: 'Big Brand Instagram Campaign',
    goal: 'Break down a fresh Instagram or social media campaign launched by a big Indian or global brand and what smaller brands can copy.',
    rssFeeds: [
      SOCIAL_FEEDS.socialSamosa,
      SOCIAL_FEEDS.gnIgCampaignsIn,
      SOCIAL_FEEDS.marketingDive,
      SOCIAL_FEEDS.socialMediaToday,
    ],
    includeGoogleTrends: false,
    promptBlueprint: `PILLAR FORMAT — MONDAY: BIG BRAND INSTAGRAM CAMPAIGN BREAKDOWN
- Pick a real, fresh campaign by a big Indian or global brand from the list (prefer Instagram / social video / digital campaigns).
- Structure:
  1. Simple 1-line hook naming the brand and the smart thing they did.
  2. Briefly explain the campaign in 2 plain lines (only facts from the article/snippet).
  3. Give 3 simple bullet takeaways on WHY it worked for social media reach or positioning.
  4. Close with 1 easy way a small business or social media manager can copy this idea on a small budget.`,
  },
  {
    id: 'unconventional-brand-growth',
    dayOfWeek: 2,
    dayName: 'Tuesday',
    label: 'Unconventional Brand Growth',
    goal: 'Decode a newer or fast-rising brand that used social media in a clever or unexpected way to grow fast organically.',
    rssFeeds: [
      SOCIAL_FEEDS.gnBreakoutPlayers,
      SOCIAL_FEEDS.gnSocialGrowth,
      SOCIAL_FEEDS.socialSamosa,
      SOCIAL_FEEDS.buffer,
    ],
    includeGoogleTrends: false,
    promptBlueprint: `PILLAR FORMAT — TUESDAY: UNCONVENTIONAL BRAND SOCIAL GROWTH
- Pick a story where a newer, challenger, or fast-rising brand grew fast on social media without boring big-budget ads (always prefer newer/breakout players over giant legacy corporations).
- Structure:
  1. Scroll-stopping 1-line hook naming the brand or contrasting what old brands do vs. what this new player did.
  2. Explain their smart social media move in plain, everyday English.
  3. Break down the exact positioning or content lesson in 2–3 short points.
  4. End cleanly with 1 crisp closing takeaway line. Do NOT end with a question.`,
  },
  {
    id: 'trending-reels-formats',
    dayOfWeek: 3,
    dayName: 'Wednesday',
    label: 'Trending Reels / Shorts Formats',
    goal: 'Share trending Instagram Reels and Shorts video formats, hooks, and content ideas doing well this month.',
    rssFeeds: [
      SOCIAL_FEEDS.buffer,
      SOCIAL_FEEDS.socialMediaExaminer,
      SOCIAL_FEEDS.gnReelsFormats,
      SOCIAL_FEEDS.socialMediaToday,
    ],
    includeGoogleTrends: false,
    promptBlueprint: `PILLAR FORMAT — WEDNESDAY: TRENDING REELS / SHORTS FORMATS THIS MONTH
- Pick a fresh Instagram Reels / Shorts / short-form video strategy or format article from the list.
- Structure:
  1. Clear hook telling social media managers what video format or Reels mechanic is working right now.
  2. Explain the format/feature in plain words (what happens in the first 3 seconds, how the video flows, why people watch till the end or share it).
  3. Give a ready-to-shoot step-by-step template a business page can film on a phone today.
  4. End cleanly with 1 short closing line. Do NOT end with a question.`,
  },
  {
    id: 'non-business-inspo',
    dayOfWeek: 4,
    dayName: 'Thursday',
    label: 'Steal From Non-Business Content',
    goal: 'Take a viral non-business trend, meme, or pop-culture moment and show business pages step-by-step how to turn it into great Reels/videos.',
    rssFeeds: [
      SOCIAL_FEEDS.knowYourMeme,
      SOCIAL_FEEDS.gnViralMemesIn,
      SOCIAL_FEEDS.tubefilter,
    ],
    includeGoogleTrends: true,
    promptBlueprint: `PILLAR FORMAT — THURSDAY: STEAL FROM NON-BUSINESS CONTENT FOR BUSINESS PAGES
- Pick 1 viral NON-BUSINESS trend, meme, creator moment, or Indian pop-culture buzz from the list (skip sensitive tragedies/politics — pick fun, relatable, cultural, or viral video moments).
- Structure:
  1. Hook: "Most business pages only copy other business pages. That is why their Reels feel boring." (or a fresh variation naming today's viral non-business trend).
  2. Explain in 1–2 simple lines what this viral non-business trend/format is and why normal people love watching or sharing it.
  3. Show **3 concrete Reel ideas** for how different businesses can adapt it today:
     → Idea 1 (e.g., for a café / D2C / local brand)
     → Idea 2 (e.g., for an agency / SaaS / service business)
     → Idea 3 (e.g., for a founder / personal brand)
  4. End with 1 short line on why watching normal internet culture beats staring at competitor pages.`,
  },
  {
    id: 'channel-decode',
    dayOfWeek: 5,
    dayName: 'Friday',
    label: 'Channel Decode of the Week',
    goal: 'Decode a fast-rising or standout Instagram/creator channel — how they grew followers quickly, their repeatable video style, and what businesses can copy.',
    rssFeeds: [
      SOCIAL_FEEDS.gnBreakoutPlayers,
      SOCIAL_FEEDS.tubefilter,
      SOCIAL_FEEDS.gnCreatorGrowth,
      SOCIAL_FEEDS.socialMediaToday,
    ],
    includeGoogleTrends: false,
    includeChannelsRoster: true,
    promptBlueprint: `PILLAR FORMAT — FRIDAY: CHANNEL DECODE OF THE WEEK
- Prefer a newer, fast-rising creator or breakout brand channel from the news list or the featured Instagram channels roster (prioritize newer/fast-growing players over decades-old legacy giants).
- IMPORTANT: Only state real strategies and traits supported by the provided notes/article — never invent fake follower counts or fake stats!
- Structure:
  1. Scroll-stopping 1-line hook naming the channel/creator and what makes their fast growth stand out.
  2. Decode their growth playbook in 3 clear, simple bullets:
     → Their hook / first 3 seconds
     → Their repeatable content format or series
     → Their positioning (why they stand out from every other page)
  3. End with 1 practical lesson any business page or social media manager can steal this week.`,
  },
  {
    id: 'organic-growth-positioning',
    dayOfWeek: 6,
    dayName: 'Saturday',
    label: 'Organic Growth & Online Positioning',
    goal: 'Share a practical playbook on growing followers organically, content positioning, and turning viewers into loyal followers.',
    rssFeeds: [
      SOCIAL_FEEDS.buffer,
      SOCIAL_FEEDS.socialMediaExaminer,
      SOCIAL_FEEDS.socialMediaToday,
      SOCIAL_FEEDS.tubefilter,
    ],
    includeGoogleTrends: false,
    promptBlueprint: `PILLAR FORMAT — SATURDAY: ORGANIC GROWTH & ONLINE POSITIONING
- Pick the strongest organic growth, algorithm, Reels retention, or online positioning insight from the list.
- Structure:
  1. Sharp, simple hook calling out a common mistake business pages or creators make when trying to grow followers.
  2. Share the real insight from today's article/update in plain English.
  3. Give 3 simple, practical steps to improve organic reach, positioning, or follower conversion.
  4. End cleanly with 1 strong closing statement. Do NOT end with a question.`,
  },
];

export function getIstWeekday(date: Date = new Date()): number {
  const shortDay = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
  }).format(date);
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return map[shortDay] ?? 1;
}

export function getPillarById(id?: string): ContentPillar | undefined {
  if (!id?.trim()) return undefined;
  return WEEKLY_PILLARS.find((p) => p.id === id.trim());
}

export function getPillarForDate(date: Date = new Date(), overrideId?: PillarId | string): ContentPillar {
  const overridden = getPillarById(overrideId);
  if (overridden) return overridden;
  const day = getIstWeekday(date);
  return WEEKLY_PILLARS.find((p) => p.dayOfWeek === day) ?? WEEKLY_PILLARS[1];
}

export function parseChannelsMarkdown(raw: string): ChannelEntry[] {
  const entries: ChannelEntry[] = [];
  for (const rawLine of raw.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith('- ')) continue;
    const parts = line
      .slice(2)
      .split('|')
      .map((p) => p.trim());
    if (parts.length < 3 || !parts[0]) continue;
    entries.push({
      handle: parts[0],
      category: parts[1],
      notes: parts.slice(2).join(' | '),
    });
  }
  return entries;
}

export async function loadChannelRosterAsTrends(
  history: RunHistoryEntry[],
  filePath = DEFAULT_CHANNELS_PATH
): Promise<TrendItem[]> {
  let raw = '';
  try {
    raw = await fs.readFile(filePath, 'utf-8');
  } catch {
    return [];
  }

  const channels = parseChannelsMarkdown(raw);
  const cutoffMs = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const recentlyDecoded = new Set<string>();

  for (const entry of history) {
    if (entry.dryRun) continue;
    const publishedAnywhere =
      entry.publish?.linkedin?.status === 'published' || entry.publish?.x?.status === 'published';
    if (!publishedAnywhere) continue;
    const ts = Date.parse(entry.timestamp);
    if (Number.isFinite(ts) && ts < cutoffMs) continue;
    const combined = `${entry.trend.title} ${entry.trend.url}`.toLowerCase();
    for (const ch of channels) {
      if (combined.includes(ch.handle.toLowerCase())) {
        recentlyDecoded.add(ch.handle.toLowerCase());
      }
    }
  }

  const unseenChannels = channels.filter((c) => !recentlyDecoded.has(c.handle.toLowerCase()));
  const chosen = (unseenChannels.length > 0 ? unseenChannels : channels).slice(0, 5);

  return chosen.map((ch) => {
    const cleanHandle = ch.handle.replace(/^@/, '');
    return {
      id: `channel:${cleanHandle}`,
      title: `Channel Decode: ${ch.handle} (${ch.category})`,
      url: `https://www.instagram.com/${cleanHandle}/`,
      source: 'Top Instagram Channels Roster',
      sourceType: 'channel-roster' as const,
      summary: `${ch.handle} (${ch.category}): ${ch.notes}`,
      articleText: `Channel: ${ch.handle}\nCategory: ${ch.category}\nKnown growth & positioning playbook: ${ch.notes}`,
    };
  });
}
