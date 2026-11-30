export interface PersonaConfig {
  name: string;
  geo: string;
  niche: string;
  subreddits: string[];
  rssFeeds: string[];
  includeGoogleTrends: boolean;
  includeHackerNews: boolean;
  linkedinMaxChars: number;
  xMaxChars: number;
  maxHashtags: number;
}

export interface PersonaProfile {
  config: PersonaConfig;
  body: string;
  raw: string;
}

export type TrendSourceType = 'google-trends' | 'reddit' | 'hacker-news' | 'rss' | 'channel-roster';

export interface TrendItem {
  id: string;
  title: string;
  url: string;
  source: string;
  sourceType: TrendSourceType;
  summary: string;
  articleText?: string;
  publishedAt?: string;
  engagementScore?: number;
}

export type PillarId =
  | 'big-brand-ig-campaign'
  | 'unconventional-brand-growth'
  | 'trending-reels-formats'
  | 'non-business-inspo'
  | 'channel-decode'
  | 'organic-growth-positioning'
  | 'weekly-social-recap';

export interface ContentPillar {
  id: PillarId;
  dayOfWeek: number; // 0 = Sun, 1 = Mon, ... 6 = Sat (IST)
  dayName: string;
  label: string;
  goal: string;
  rssFeeds: string[];
  includeGoogleTrends: boolean;
  includeChannelsRoster?: boolean;
  promptBlueprint: string;
}

export interface ChannelEntry {
  handle: string;
  category: string;
  notes: string;
}

export interface GeneratedContent {
  pillarId: PillarId;
  pillarLabel: string;
  selectedTrendTitle: string;
  selectedTrendUrl: string;
  selectedTrendSource: string;
  angle: string;
  linkedinPost: string;
  xPost: string;
  modelUsed: string;
}

export interface PlatformPublishResult {
  platform: 'linkedin' | 'x';
  status: 'published' | 'dry-run' | 'skipped' | 'fallback' | 'failed';
  postId?: string;
  postUrl?: string;
  intentUrl?: string;
  message: string;
  warning?: string;
}

export interface RunHistoryEntry {
  timestamp: string;
  dryRun: boolean;
  pillarId?: PillarId;
  pillarLabel?: string;
  trend: {
    title: string;
    url: string;
    source: string;
    angle: string;
  };
  content: {
    linkedinPost: string;
    xPost: string;
    modelUsed: string;
  };
  publish: {
    linkedin: PlatformPublishResult;
    x: PlatformPublishResult;
  };
}

export interface PipelineOptions {
  dryRun?: boolean;
  skipLinkedIn?: boolean;
  skipX?: boolean;
  persistHistory?: boolean;
  pillarOverride?: PillarId;
}

export interface PipelineResult {
  persona: PersonaProfile;
  pillar: ContentPillar;
  fetchedCount: number;
  unseenCount: number;
  generated: GeneratedContent;
  linkedin: PlatformPublishResult;
  x: PlatformPublishResult;
  historyEntry: RunHistoryEntry;
  skippedAlreadyPostedToday?: boolean;
}
