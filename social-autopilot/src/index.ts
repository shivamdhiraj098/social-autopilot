import path from 'node:path';
import dotenv from 'dotenv';
import { PROJECT_ROOT } from './persona.js';
import { runPipeline } from './pipeline.js';

dotenv.config({ path: path.join(PROJECT_ROOT, '.env') });

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run') || process.env.DRY_RUN === 'true';
  const skipLinkedIn = args.has('--skip-linkedin') ? true : undefined;
  const skipX = args.has('--skip-x') ? true : undefined;

  const result = await runPipeline({ dryRun, skipLinkedIn, skipX });

  console.log('\n================ LINKEDIN POST ================');
  console.log(result.generated.linkedinPost);
  console.log(`\n(${result.generated.linkedinPost.length} chars)`);

  console.log('\n================ X (TWITTER) POST ================');
  console.log(result.generated.xPost);
  console.log(`\n(${result.generated.xPost.length}/280 chars)`);
  console.log('==================================================\n');

  if (!dryRun && result.linkedin.status === 'failed' && result.x.status === 'failed') {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('\n[Social Autopilot Error]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
