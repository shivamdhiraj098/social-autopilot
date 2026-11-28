import fs from 'node:fs/promises';
import path from 'node:path';
import { PROJECT_ROOT } from './persona.js';
import { normalizeTrendKey } from './trends.js';
import type { RunHistoryEntry, TrendItem } from './types.js';

export const DEFAULT_HISTORY_PATH = path.join(PROJECT_ROOT, 'data', 'history.json');
const MAX_HISTORY_ENTRIES = 200;
const DEDUPE_WINDOW_DAYS = 30;

export async function loadHistory(filePath = DEFAULT_HISTORY_PATH): Promise<RunHistoryEntry[]> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RunHistoryEntry[]) : [];
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return [];
    }
    throw err;
  }
}

export async function appendHistory(
  entry: RunHistoryEntry,
  filePath = DEFAULT_HISTORY_PATH
): Promise<RunHistoryEntry[]> {
  const existing = await loadHistory(filePath);
  const updated = [entry, ...existing].slice(0, MAX_HISTORY_ENTRIES);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(updated, null, 2)}\n`, 'utf-8');
  return updated;
}

export function getIstDateKey(date: Date | string = new Date()): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function hasPublishedToday(
  history: RunHistoryEntry[],
  now: Date = new Date()
): boolean {
  const todayKey = getIstDateKey(now);
  return history.some((entry) => {
    if (entry.dryRun) return false;
    const publishedAnywhere =
      entry.publish?.linkedin?.status === 'published' || entry.publish?.x?.status === 'published';
    if (!publishedAnywhere) return false;
    const ts = Date.parse(entry.timestamp);
    if (!Number.isFinite(ts)) return false;
    return getIstDateKey(new Date(ts)) === todayKey;
  });
}

export function filterUnseenTrends(
  trends: TrendItem[],
  history: RunHistoryEntry[],
  windowDays = DEDUPE_WINDOW_DAYS
): TrendItem[] {
  const cutoffMs = Date.now() - windowDays * 24 * 60 * 60 * 1000;
  const recentKeys = new Set<string>();

  for (const entry of history) {
    // Only deduplicate against real runs where at least one platform actually published
    if (entry.dryRun) continue;
    const publishedAnywhere =
      entry.publish?.linkedin?.status === 'published' || entry.publish?.x?.status === 'published';
    if (!publishedAnywhere) continue;
    const ts = Date.parse(entry.timestamp);
    if (Number.isFinite(ts) && ts < cutoffMs) continue;
    if (entry.trend.title) recentKeys.add(normalizeTrendKey(entry.trend.title));
    if (entry.trend.url) recentKeys.add(normalizeTrendKey(entry.trend.url));
  }

  return trends.filter((item) => {
    const titleKey = normalizeTrendKey(item.title);
    const urlKey = normalizeTrendKey(item.url);
    return !recentKeys.has(titleKey) && !recentKeys.has(urlKey);
  });
}
