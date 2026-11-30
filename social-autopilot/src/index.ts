import path from 'node:path';
import dotenv from 'dotenv';
import { getPillarById } from './calendar.js';
import { PROJECT_ROOT } from './persona.js';
import { parseEnvBool, runPipeline } from './pipeline.js';
import type { PillarId } from './types.js';

dotenv.config({ path: path.join(PROJECT_ROOT, '.env') });

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  const dryRun = args.has('--dry-run') || parseEnvBool(process.env.DRY_RUN, false);
  const skipLinkedIn = args.has('--skip-linkedin') ? true : undefined;
  const skipX = args.has('--skip-x') ? true : undefined;

  const pillarFlag = argv.find((a) => a.startsWith('--pillar='))?.slice('--pillar='.length);
  let pillarOverride: PillarId | undefined;
  if (pillarFlag && pillarFlag !== 'auto') {
    const matched = getPillarById(pillarFlag);
    if (!matched) {
      throw new Error(
        `Unknown --pillar="${pillarFlag}". Valid pillars: big-brand-ig-campaign, unconventional-brand-growth, trending-reels-formats, non-business-inspo, channel-decode, organic-growth-positioning, weekly-social-recap`
      );
    }
    pillarOverride = matched.id;
  }

  const result = await runPipeline({ dryRun, skipLinkedIn, skipX, pillarOverride });

  if (result.skippedAlreadyPostedToday) {
    return;
  }

  console.log(`\n================ LINKEDIN POST (${result.pillar.label}) ================`);
  console.log(result.generated.linkedinPost);
  console.log(`\n(${result.generated.linkedinPost.length} chars)`);

  if (result.x.status !== 'skipped') {
    console.log('\n================ X (TWITTER) POST ================');
    console.log(result.generated.xPost);
    console.log(`\n(${result.generated.xPost.length}/280 chars)`);
  }
  console.log('==================================================\n');

  if (!dryRun) {
    const anyFailed = result.linkedin.status === 'failed' || result.x.status === 'failed';
    const anyPublished =
      result.linkedin.status === 'published' || result.x.status === 'published';

    if (anyFailed) {
      console.error('[Social Autopilot] One or more enabled publishers failed.');
      process.exitCode = 1;
    } else if (!anyPublished) {
      console.error(
        '[Social Autopilot] Live run completed without publishing to any platform (check LINKEDIN_WEBHOOK_URL or platform secrets).'
      );
      process.exitCode = 1;
    }
  }
}

main().catch((err) => {
  console.error('\n[Social Autopilot Error]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
