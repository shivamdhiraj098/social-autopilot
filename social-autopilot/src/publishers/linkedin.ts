import type { PlatformPublishResult } from '../types.js';

export interface LinkedInPostPayload {
  author: string;
  commentary: string;
  visibility: 'PUBLIC';
  distribution: {
    feedDistribution: 'MAIN_FEED';
    targetEntities: never[];
    thirdPartyDistributionChannels: never[];
  };
  lifecycleState: 'PUBLISHED';
  isReshareDisabledByAuthor: boolean;
}

export function buildLinkedInPostPayload(
  authorUrn: string,
  commentary: string
): LinkedInPostPayload {
  const normalizedUrn = authorUrn.startsWith('urn:li:')
    ? authorUrn.trim()
    : `urn:li:person:${authorUrn.trim()}`;

  return {
    author: normalizedUrn,
    commentary: commentary.trim(),
    visibility: 'PUBLIC',
    distribution: {
      feedDistribution: 'MAIN_FEED',
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };
}

export function checkLinkedInTokenExpiry(expiresAtIso?: string): {
  expired: boolean;
  warning?: string;
} {
  if (!expiresAtIso?.trim()) return { expired: false };
  const expiryMs = Date.parse(expiresAtIso.trim());
  if (!Number.isFinite(expiryMs)) return { expired: false };

  const daysLeft = Math.ceil((expiryMs - Date.now()) / (1000 * 60 * 60 * 24));
  if (daysLeft <= 0) {
    return {
      expired: true,
      warning:
        'LinkedIn access token has expired (60-day limit). Run `npm run auth:linkedin` to refresh it in ~20 seconds.',
    };
  }
  if (daysLeft <= 7) {
    return {
      expired: false,
      warning: `LinkedIn access token expires in ${daysLeft} day(s) (${expiresAtIso}). Run \`npm run auth:linkedin\` soon to keep auto-posting uninterrupted.`,
    };
  }
  return { expired: false };
}

export async function publishToLinkedIn(
  text: string,
  options: { dryRun?: boolean; skip?: boolean; trendTitle?: string; trendUrl?: string } = {}
): Promise<PlatformPublishResult> {
  if (options.skip) {
    return {
      platform: 'linkedin',
      status: 'skipped',
      message: 'Skipped via --skip-linkedin flag.',
    };
  }

  const webhookUrl = process.env.LINKEDIN_WEBHOOK_URL?.trim();
  const expiryCheck = webhookUrl
    ? { expired: false }
    : checkLinkedInTokenExpiry(process.env.LINKEDIN_TOKEN_EXPIRES_AT);

  if (options.dryRun) {
    return {
      platform: 'linkedin',
      status: 'dry-run',
      message: `Dry run OK (${text.length} chars ready for LinkedIn${webhookUrl ? ' via Make.com Webhook' : ''}).`,
      warning: expiryCheck.warning,
    };
  }

  // Option 2: Make.com (or any webhook) — zero LinkedIn Developer App or Company Page required
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.trim(),
          trendTitle: options.trendTitle ?? '',
          trendUrl: options.trendUrl ?? '',
          source: 'social-autopilot',
          timestamp: new Date().toISOString(),
        }),
      });

      if (!res.ok) {
        const errBody = await res.text();
        return {
          platform: 'linkedin',
          status: 'failed',
          message: `Make.com Webhook error HTTP ${res.status}: ${errBody.slice(0, 300)}`,
        };
      }

      return {
        platform: 'linkedin',
        status: 'published',
        postUrl: 'https://www.linkedin.com/feed/',
        message: 'Sent to Make.com Webhook -> published to LinkedIn.',
      };
    } catch (err) {
      return {
        platform: 'linkedin',
        status: 'failed',
        message: `Make.com Webhook network error: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  const accessToken = process.env.LINKEDIN_ACCESS_TOKEN?.trim();
  const personUrn = process.env.LINKEDIN_PERSON_URN?.trim();
  const apiVersion = process.env.LINKEDIN_API_VERSION?.trim() || '202610';

  if (!accessToken || !personUrn) {
    return {
      platform: 'linkedin',
      status: 'skipped',
      message:
        'Missing LINKEDIN_ACCESS_TOKEN or LINKEDIN_PERSON_URN. Run `npm run auth:linkedin` to connect your free LinkedIn Developer app.',
      warning: expiryCheck.warning,
    };
  }

  const payload = buildLinkedInPostPayload(personUrn, text);

  try {
    const res = await fetch('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0',
        'Linkedin-Version': apiVersion,
      },
      body: JSON.stringify(payload),
    });

    if (res.status === 401) {
      return {
        platform: 'linkedin',
        status: 'failed',
        message:
          'LinkedIn returned 401 Unauthorized (token expired or invalid). Run `npm run auth:linkedin` to generate a fresh 60-day token.',
        warning: expiryCheck.warning,
      };
    }

    if (!res.ok) {
      const errBody = await res.text();
      return {
        platform: 'linkedin',
        status: 'failed',
        message: `LinkedIn API error HTTP ${res.status}: ${errBody.slice(0, 300)}`,
        warning: expiryCheck.warning,
      };
    }

    const postId = res.headers.get('x-restli-id') || undefined;
    const postUrl = postId
      ? `https://www.linkedin.com/feed/update/${encodeURIComponent(postId)}`
      : 'https://www.linkedin.com/feed/';

    return {
      platform: 'linkedin',
      status: 'published',
      postId,
      postUrl,
      message: 'Published directly to LinkedIn.',
      warning: expiryCheck.warning,
    };
  } catch (err) {
    return {
      platform: 'linkedin',
      status: 'failed',
      message: `LinkedIn network error: ${err instanceof Error ? err.message : String(err)}`,
      warning: expiryCheck.warning,
    };
  }
}
