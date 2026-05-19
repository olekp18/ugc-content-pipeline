import './utils/loadEnv.js';
import cron from 'node-cron';
import { runPipeline } from './pipeline.js';

const args = process.argv.slice(2);
const isOnce = args.includes('--once');
const isTest = args.includes('--test');

if (isOnce || isTest) {
  // Run immediately — --test skips the email send
  runPipeline({ dryRun: isTest }).catch(err => {
    console.error('[Pipeline] Fatal error:', err);
    process.exit(1);
  });
} else {
  console.log('[Scheduler] UGC pipeline scheduler started');
  console.log('[Scheduler] Pipeline: 8:00 AM UK time daily');
  console.log('[Scheduler] Summary email: 9:00 AM UK time daily\n');

  // Pipeline runs at 8:00 AM UK time (UTC+0 in winter, UTC+1 in summer)
  // node-cron runs in local/server time — using UTC and accounting for BST via
  // running two jobs: one for GMT (8am UTC = 8am UK winter) and one for BST
  // Simplest reliable approach: run at 7am UTC — will be 8am BST (summer) or
  // 7am GMT (winter needs 8am UTC). Use TZ env or ship with a fixed UTC offset.
  // We schedule at 7am UTC so it fires at 8am UK during BST (Mar–Oct).
  // Add a second cron at 8am UTC for GMT season (Oct–Mar).
  // In production, set TZ=Europe/London on the server and use 8am directly.

  const pipelineSchedule = process.env.TZ === 'Europe/London'
    ? '0 8 * * *'      // 8am when TZ is set correctly on server
    : '0 7,8 * * *';   // 7am + 8am UTC covers both GMT and BST

  cron.schedule(pipelineSchedule, async () => {
    const hour = new Date().toLocaleString('en-GB', { timeZone: 'Europe/London', hour: 'numeric', hour12: false });
    // Only run once — skip the duplicate fire (7am fires in BST, 8am fires in GMT)
    if (process.env.TZ !== 'Europe/London' && hour !== '8') return;

    console.log(`[Cron] Pipeline triggered at ${new Date().toLocaleString('en-GB', { timeZone: 'Europe/London' })} UK`);
    try {
      await runPipeline({ dryRun: false });
    } catch (err) {
      console.error('[Cron] Pipeline failed:', err.message);
    }
  }, { timezone: 'Europe/London' });

  console.log('[Scheduler] Waiting for 8:00 AM UK time...');
  console.log('[Scheduler] Run with --once to execute immediately, --test to skip email\n');
}
