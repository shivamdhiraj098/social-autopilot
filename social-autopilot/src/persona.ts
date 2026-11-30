import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PersonaConfig, PersonaProfile } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..');
export const DEFAULT_PERSONA_PATH = path.join(PROJECT_ROOT, 'persona.md');

export const DEFAULT_PERSONA_CONFIG: PersonaConfig = {
  name: 'shivam dhiraj',
  geo: 'IN',
  niche:
    'Social media strategy, Instagram Reels & Shorts formats, organic follower growth, online positioning, brand social campaigns, and decoding top channels (India + Global)',
  subreddits: [],
  rssFeeds: [
    'https://feeds.feedburner.com/SocialSamosa',
    'https://buffer.com/resources/rss/',
    'https://www.socialmediatoday.com/feeds/news/',
    'https://www.socialmediaexaminer.com/feed/',
    'https://www.marketingdive.com/feeds/news/',
    'https://www.tubefilter.com/feed/',
    'https://knowyourmeme.com/newsfeed.rss',
    'https://news.google.com/rss/search?q=Instagram+brand+campaign+India+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
    'https://news.google.com/rss/search?q=Instagram+Reels+trending+format+hooks+when:30d&hl=en-IN&gl=IN&ceid=IN:en',
  ],
  includeGoogleTrends: true,
  includeHackerNews: false,
  linkedinMaxChars: 1150,
  xMaxChars: 280,
  maxHashtags: 3,
};

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"');
  }
  return trimmed;
}

function parseBool(value: string, fallback: boolean): boolean {
  const lower = value.trim().toLowerCase();
  if (lower === 'true' || lower === 'yes') return true;
  if (lower === 'false' || lower === 'no') return false;
  return fallback;
}

function parseIntSafe(value: string, fallback: number): number {
  const n = Number.parseInt(value.trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function parsePersonaMarkdown(raw: string): PersonaProfile {
  const normalized = raw.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);

  const config: PersonaConfig = {
    ...DEFAULT_PERSONA_CONFIG,
    subreddits: [...DEFAULT_PERSONA_CONFIG.subreddits],
    rssFeeds: [...DEFAULT_PERSONA_CONFIG.rssFeeds],
  };

  if (!match) {
    return { config, body: normalized.trim(), raw: normalized };
  }

  const frontmatter = match[1];
  const body = match[2].trim();

  const lines = frontmatter.split('\n');
  let activeListKey: 'subreddits' | 'rssFeeds' | null = null;
  let sawSubreddits = false;
  let sawRssFeeds = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('- ') && activeListKey) {
      const item = stripQuotes(line.slice(2));
      if (item) {
        config[activeListKey].push(item);
      }
      continue;
    }

    activeListKey = null;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim();
    const rawValue = line.slice(colonIdx + 1).trim();

    switch (key) {
      case 'name':
        if (rawValue) config.name = stripQuotes(rawValue);
        break;
      case 'geo':
        if (rawValue) config.geo = stripQuotes(rawValue).toUpperCase();
        break;
      case 'niche':
        if (rawValue) config.niche = stripQuotes(rawValue);
        break;
      case 'subreddits':
        if (!sawSubreddits) {
          config.subreddits = [];
          sawSubreddits = true;
        }
        if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
          const items = rawValue
            .slice(1, -1)
            .split(',')
            .map((s) => stripQuotes(s))
            .filter(Boolean);
          config.subreddits = items;
        } else {
          activeListKey = 'subreddits';
        }
        break;
      case 'rssFeeds':
        if (!sawRssFeeds) {
          config.rssFeeds = [];
          sawRssFeeds = true;
        }
        if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
          const items = rawValue
            .slice(1, -1)
            .split(',')
            .map((s) => stripQuotes(s))
            .filter(Boolean);
          config.rssFeeds = items;
        } else {
          activeListKey = 'rssFeeds';
        }
        break;
      case 'includeGoogleTrends':
        config.includeGoogleTrends = parseBool(rawValue, config.includeGoogleTrends);
        break;
      case 'includeHackerNews':
        config.includeHackerNews = parseBool(rawValue, config.includeHackerNews);
        break;
      case 'linkedinMaxChars':
        config.linkedinMaxChars = parseIntSafe(rawValue, config.linkedinMaxChars);
        break;
      case 'xMaxChars':
        config.xMaxChars = Math.min(280, parseIntSafe(rawValue, config.xMaxChars));
        break;
      case 'maxHashtags':
        config.maxHashtags = Math.max(0, Math.min(10, Number.parseInt(rawValue, 10) || 0));
        break;
      default:
        break;
    }
  }

  return { config, body, raw: normalized };
}

function escapeYamlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function serializePersonaMarkdown(config: PersonaConfig, body: string): string {
  const subredditsBlock =
    config.subreddits.length > 0
      ? config.subreddits.map((s) => `  - ${s.replace(/^r\//i, '').trim()}`).join('\n')
      : '  []';

  const rssBlock =
    config.rssFeeds.length > 0
      ? config.rssFeeds.map((url) => `  - ${url.trim()}`).join('\n')
      : '  []';

  const frontmatter = [
    '---',
    `name: "${escapeYamlString(config.name)}"`,
    `geo: "${escapeYamlString(config.geo.toUpperCase())}"`,
    `niche: "${escapeYamlString(config.niche)}"`,
    config.subreddits.length > 0 ? `subreddits:\n${subredditsBlock}` : 'subreddits: []',
    config.rssFeeds.length > 0 ? `rssFeeds:\n${rssBlock}` : 'rssFeeds: []',
    `includeGoogleTrends: ${config.includeGoogleTrends}`,
    `includeHackerNews: ${config.includeHackerNews}`,
    `linkedinMaxChars: ${config.linkedinMaxChars}`,
    `xMaxChars: ${Math.min(280, config.xMaxChars)}`,
    `maxHashtags: ${config.maxHashtags}`,
    '---',
  ].join('\n');

  return `${frontmatter}\n\n${body.trim()}\n`;
}

export async function loadPersona(filePath = DEFAULT_PERSONA_PATH): Promise<PersonaProfile> {
  const raw = await fs.readFile(filePath, 'utf-8');
  return parsePersonaMarkdown(raw);
}

export async function savePersona(
  config: PersonaConfig,
  body: string,
  filePath = DEFAULT_PERSONA_PATH
): Promise<PersonaProfile> {
  const serialized = serializePersonaMarkdown(config, body);
  await fs.writeFile(filePath, serialized, 'utf-8');
  return parsePersonaMarkdown(serialized);
}
