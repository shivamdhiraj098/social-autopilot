import fs from 'node:fs/promises';
import { generateSocialContent } from './generator.js';
import { appendHistory, filterUnseenTrends, hasPublishedToday, loadHistory } from './history.js';
import { loadPersona } from './persona.js';
import { publishToLinkedIn } from './publishers/linkedin.js';
import { publishToX } from './publishers/x.js';
import { fetchAllTrends } from './trends.js';
import type { PipelineOptions, PipelineResult, RunHistoryEntry } from './types.js';

export function parseEnvBool(value: string | undefined, defaultValue = false): boolean {
  if (value === undefined) return defaultValue;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no' || normalized === '') {
    return false;
  }
  return defaultValue;
}

async function writeGitHubSummary(result: PipelineResult): Promise<void> {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;

  const lines = [
    `## Social Autopilot Run (${result.historyEntry.dryRun ? 'Dry Run' : 'Live'})`,
    '',
    `- **Selected Trend:** [${result.generated.selectedTrendTitle}](${result.generated.selectedTrendUrl}) _(${result.generated.selectedTrendSource})_`,
    `- **Angle:** ${result.generated.angle}`,
    `- **Model Used:** \`${result.generated.modelUsed}\``,
    `- **LinkedIn:** \`${result.linkedin.status}\` — ${result.linkedin.postUrl ? `[View Post](${result.linkedin.postUrl})` : result.linkedin.message}`,
    `- **X (Twitter):** \`${result.x.status}\` — ${result.x.postUrl ? `[View Post](${result.x.postUrl})` : result.x.intentUrl && result.x.status !== 'skipped' ? `[1-Click Publish on X](${result.x.intentUrl})` : result.x.message}`,
    '',
  ];

  if (result.linkedin.warning) {
    lines.push(`> [!WARNING]`, `> **LinkedIn:** ${result.linkedin.warning}`, '');
  }
  if (result.x.warning) {
    lines.push(`> [!WARNING]`, `> **X:** ${result.x.warning}`, '');
  }

  lines.push(
    '### LinkedIn Post',
    '```text',
    result.generated.linkedinPost,
    '```',
    '',
    '### X (Twitter) Post',
    '```text',
    result.generated.xPost,
    '```',
    ''
  );

  await fs.appendFile(summaryPath, `${lines.join('\n')}\n`, 'utf-8');
}

export async function runPipeline(options: PipelineOptions = {}): Promise<PipelineResult> {
  const dryRun = options.dryRun ?? parseEnvBool(process.env.DRY_RUN, false);
  const skipLinkedIn = options.skipLinkedIn ?? false;
  const skipX = options.skipX ?? !parseEnvBool(process.env.ENABLE_X, false);

  // Secret-safe preflight check (never logs actual keys or webhook URLs)
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasWebhook = Boolean(process.env.LINKEDIN_WEBHOOK_URL?.trim());
  const hasLinkedInToken = Boolean(
    process.env.LINKEDIN_ACCESS_TOKEN?.trim() && process.env.LINKEDIN_PERSON_URN?.trim()
  );
  console.log(`\n[0/5] Preflight config:`);
  console.log(`      Mode: ${dryRun ? 'DRY RUN (no publishing)' : 'LIVE'}`);
  console.log(`      GEMINI_API_KEY: ${hasGeminiKey ? 'configured' : 'MISSING'}`);
  console.log(
    `      LinkedIn target: ${skipLinkedIn ? 'skipped' : hasWebhook ? 'Make.com Webhook (configured)' : hasLinkedInToken ? 'Direct LinkedIn API (configured)' : 'MISSING'}`
  );
  console.log(`      X (Twitter): ${skipX ? 'disabled (LinkedIn-only mode)' : 'enabled'}`);

  console.log(`[1/5] Loading persona.md...`);
  const persona = await loadPersona();
  console.log(`      Persona: ${persona.config.name} | Region: ${persona.config.geo}`);

  const history = await loadHistory();
  const skipIfPostedToday = parseEnvBool(process.env.SKIP_IF_POSTED_TODAY, false);
  if (!dryRun && skipIfPostedToday && hasPublishedToday(history)) {
    console.log(
      `[Skip] Already published a post today (IST). Catch-up backup slot exiting cleanly with no duplicate post.`
    );
    const emptyContent = {
      selectedTrendTitle: '',
      selectedTrendUrl: '',
      selectedTrendSource: '',
      angle: '',
      linkedinPost: '',
      xPost: '',
      modelUsed: 'skipped',
    };
    const skippedLi = {
      platform: 'linkedin' as const,
      status: 'skipped' as const,
      message: 'Already published today (IST).',
    };
    const skippedX = {
      platform: 'x' as const,
      status: 'skipped' as const,
      message: 'Already published today (IST).',
    };
    return {
      persona,
      fetchedCount: 0,
      unseenCount: 0,
      generated: emptyContent,
      linkedin: skippedLi,
      x: skippedX,
      historyEntry: {
        timestamp: new Date().toISOString(),
        dryRun: false,
        trend: { title: '', url: '', source: '', angle: '' },
        content: { linkedinPost: '', xPost: '', modelUsed: 'skipped' },
        publish: { linkedin: skippedLi, x: skippedX },
      },
      skippedAlreadyPostedToday: true,
    };
  }

  console.log(`[2/5] Fetching live free trends...`);
  const { trends, sourceSummary } = await fetchAllTrends(persona.config);
  for (const s of sourceSummary) {
    if (s.error) {
      console.warn(`      - ${s.source}: failed (${s.error})`);
    } else {
      console.log(`      - ${s.source}: ${s.count} items`);
    }
  }

  const unseen = filterUnseenTrends(trends, history);
  const pool = unseen.length > 0 ? unseen : trends;
  console.log(`      Total unique trends: ${trends.length} | Unseen (last 30d): ${unseen.length}`);

  if (pool.length === 0) {
    throw new Error('Could not fetch any trends from configured sources. Check internet connectivity or RSS URLs.');
  }

  console.log(`[3/5] Generating LinkedIn & X posts via Google Gemini Free Tier...`);
  const generated = await generateSocialContent(persona, pool);
  console.log(`      Model: ${generated.modelUsed}`);
  console.log(`      Chosen Trend: "${generated.selectedTrendTitle}" (${generated.selectedTrendSource})`);
  console.log(`      Angle: ${generated.angle}`);

  console.log(`[4/5] Publishing (${dryRun ? 'DRY RUN' : 'LIVE'})...`);
  const [linkedin, x] = await Promise.all([
    publishToLinkedIn(generated.linkedinPost, {
      dryRun,
      skip: skipLinkedIn,
      trendTitle: generated.selectedTrendTitle,
      trendUrl: generated.selectedTrendUrl,
    }),
    publishToX(generated.xPost, { dryRun, skip: skipX }),
  ]);

  console.log(`      LinkedIn -> [${linkedin.status}] ${linkedin.postUrl ?? linkedin.message}`);
  if (linkedin.warning) console.warn(`      WARNING (LinkedIn): ${linkedin.warning}`);
  console.log(`      X        -> [${x.status}] ${x.postUrl ?? x.message}`);
  if (x.status === 'fallback' && x.intentUrl) {
    console.log(`      1-Click X Link: ${x.intentUrl}`);
  }
  if (x.warning) console.warn(`      WARNING (X): ${x.warning}`);

  const historyEntry: RunHistoryEntry = {
    timestamp: new Date().toISOString(),
    dryRun,
    trend: {
      title: generated.selectedTrendTitle,
      url: generated.selectedTrendUrl,
      source: generated.selectedTrendSource,
      angle: generated.angle,
    },
    content: {
      linkedinPost: generated.linkedinPost,
      xPost: generated.xPost,
      modelUsed: generated.modelUsed,
    },
    publish: { linkedin, x },
  };

  const didPublish = linkedin.status === 'published' || x.status === 'published';
  const shouldPersist = options.persistHistory ?? (!dryRun && didPublish);
  if (shouldPersist) {
    console.log(`[5/5] Saving run to data/history.json...`);
    await appendHistory(historyEntry);
  } else if (dryRun) {
    console.log(`[5/5] Dry run complete (data/history.json unchanged).`);
  } else if (options.persistHistory === false) {
    console.log(`[5/5] History persistence disabled (data/history.json unchanged).`);
  } else {
    console.log(`[5/5] Nothing published — leaving data/history.json unchanged so this trend can be retried.`);
  }

  const result: PipelineResult = {
    persona,
    fetchedCount: trends.length,
    unseenCount: unseen.length,
    generated,
    linkedin,
    x,
    historyEntry,
  };

  await writeGitHubSummary(result);
  return result;
}
