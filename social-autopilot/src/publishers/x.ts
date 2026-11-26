import { TwitterApi } from 'twitter-api-v2';
import type { PlatformPublishResult } from '../types.js';

export function buildXIntentUrl(text: string): string {
  return `https://x.com/intent/tweet?text=${encodeURIComponent(text.trim())}`;
}

export async function publishToX(
  text: string,
  options: { dryRun?: boolean; skip?: boolean } = {}
): Promise<PlatformPublishResult> {
  const intentUrl = buildXIntentUrl(text);

  if (options.skip) {
    return {
      platform: 'x',
      status: 'skipped',
      intentUrl,
      message: 'Skipped via --skip-x flag.',
    };
  }

  if (options.dryRun) {
    return {
      platform: 'x',
      status: 'dry-run',
      intentUrl,
      message: `Dry run OK (${text.length}/280 chars ready for X).`,
    };
  }

  const appKey = process.env.X_API_KEY?.trim();
  const appSecret = process.env.X_API_SECRET?.trim();
  const accessToken = process.env.X_ACCESS_TOKEN?.trim();
  const accessSecret = process.env.X_ACCESS_TOKEN_SECRET?.trim();

  if (!appKey || !appSecret || !accessToken || !accessSecret) {
    return {
      platform: 'x',
      status: 'fallback',
      intentUrl,
      message:
        'X API credentials not configured — saved 1-click pre-filled X publish link instead.',
    };
  }

  try {
    const client = new TwitterApi({
      appKey,
      appSecret,
      accessToken,
      accessSecret,
    });

    const response = await client.v2.tweet(text.trim());
    const tweetId = response.data?.id;
    const postUrl = tweetId ? `https://x.com/i/status/${tweetId}` : 'https://x.com/home';

    return {
      platform: 'x',
      status: 'published',
      postId: tweetId,
      postUrl,
      intentUrl,
      message: 'Published directly to X (Twitter).',
    };
  } catch (err: unknown) {
    const statusCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? Number((err as { code?: unknown }).code)
        : undefined;
    const rawMsg = err instanceof Error ? err.message : String(err);

    // Gracefully fall back to 1-click intent link when X API tier/credit restrictions trigger
    if (statusCode === 402 || statusCode === 403 || /credit|tier|billing|enrolled/i.test(rawMsg)) {
      return {
        platform: 'x',
        status: 'fallback',
        intentUrl,
        message: `X API rejected automated write (${statusCode ?? 'tier limit'}). Use the saved 1-click X link to publish for $0.`,
        warning: rawMsg.slice(0, 260),
      };
    }

    return {
      platform: 'x',
      status: 'failed',
      intentUrl,
      message: `X API error: ${rawMsg.slice(0, 260)}`,
    };
  }
}
