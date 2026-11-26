import fs from 'node:fs/promises';
import { generateSocialContent } from './generator.js';
import { appendHistory, filterUnseenTrends, loadHistory } from './history.js';
import { loadPersona } from './persona.js';
import { publishToLinkedIn } from './publishers/linkedin.js';
import { publishToX } from './publishers/x.js';
import { fetchAllTrends } from './trends.js';
import type { PipelineOptions, PipelineResult, RunHistoryEntry } from './types.js';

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
    `- **X (Twitter):** \`${result.x.status}\` — ${result.x.postUrl ? `[View Post](${result.x.postUrl})` : result.x.intentUrl ? `[1-Click Publish on X](${result.x.intentUrl})` : result.x.message}`,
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
  const dryRun = options.dryRun ?? process.env.DRY_RUN === 'true';
  const skipX = options.skipX ?? process.env.ENABLE_X !== 'true';

  console.log(`\n[1/5] Loading persona.md...`);
  const persona = await loadPersona();
  console.log(`      Persona: ${persona.config.name} | Region: ${persona.config.geo}`);

  console.log(`[2/5] Fetching live free trends...`);
  const { trends, sourceSummary } = await fetchAllTrends(persona.config);
  for (const s of sourceSummary) {
    if (s.error) {
      console.warn(`      - ${s.source}: failed (${s.error})`);
    } else {
      console.log(`      - ${s.source}: ${s.count} items`);
    }
  }

  const history = await loadHistory();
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
      skip: options.skipLinkedIn,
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

  const shouldPersist = options.persistHistory ?? !dryRun;
  if (shouldPersist) {
    console.log(`[5/5] Saving run to data/history.json...`);
    await appendHistory(historyEntry);
  } else {
    console.log(`[5/5] Dry run complete (data/history.json unchanged).`);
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
