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

export type TrendSourceType = 'google-trends' | 'reddit' | 'hacker-news' | 'rss';

export interface TrendItem {
  id: string;
  title: string;
  url: string;
  source: string;
  sourceType: TrendSourceType;
  summary: string;
  publishedAt?: string;
  engagementScore?: number;
}

export interface GeneratedContent {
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
}

export interface PipelineResult {
  persona: PersonaProfile;
  fetchedCount: number;
  unseenCount: number;
  generated: GeneratedContent;
  linkedin: PlatformPublishResult;
  x: PlatformPublishResult;
  historyEntry: RunHistoryEntry;
  skippedAlreadyPostedToday?: boolean;
}
