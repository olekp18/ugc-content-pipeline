import { runTrendResearch } from './trendResearcher.js';
import { writeScript } from './scriptWriter.js';
import { writeCaptions } from './captionWriter.js';
import { ensureTab, logContent } from './sheetsLogger.js';
import { sendSummaryEmail } from './emailSender.js';

// Hook directions and CTAs are varied each day by alternating index
// In a full run the previous day's choices would be read from the sheet;
// for now we pick based on day-of-week so they naturally rotate.
const HOOK_DIRECTIONS = [
  'Start with a reveal moment — show the outcome first, then explain how it happened.',
  'Lead with a specific number that stops the scroll. "In 8 seconds. 140 languages. $0 cost."',
  'Open with a before/after contrast. What someone used to do manually vs. what takes 10 seconds now.',
  'Make it feel like a secret. Something most people don\'t know exists yet.',
  'Start with the pain point spoken out loud — say what the viewer is thinking right now.',
  'Open mid-action — as if the demo is already running when the video starts.',
  'Lead with a provocative claim about an industry or tool that\'s changing.',
];

const CTA_OPTIONS = [
  'Link in bio to try it free',
  'Comment AI and I\'ll send you the link',
  'Save this so you don\'t forget it',
];

function todayVariants() {
  const day = new Date().getDay(); // 0–6
  return {
    hookDirection: HOOK_DIRECTIONS[day % HOOK_DIRECTIONS.length],
    cta0: CTA_OPTIONS[day % CTA_OPTIONS.length],
    cta1: CTA_OPTIONS[(day + 1) % CTA_OPTIONS.length],
  };
}

export async function runPipeline({ dryRun = false } = {}) {
  const startTime = Date.now();
  console.log('\n' + '═'.repeat(60));
  console.log('UGC CONTENT PIPELINE');
  console.log(new Date().toLocaleString('en-GB', { timeZone: 'Europe/London' }) + ' UK time');
  console.log('═'.repeat(60) + '\n');

  // ── Part 1: Research ──────────────────────────────────────────
  console.log('PART 1 — TREND RESEARCH\n');
  const tools = await runTrendResearch();

  if (!tools || tools.length < 2) {
    console.error('[Pipeline] Not enough tools found — aborting');
    return null;
  }

  const { hookDirection, cta0, cta1 } = todayVariants();
  const ctaChoices = [cta0, cta1];

  // ── Parts 2 & 3: Scripts + Captions ──────────────────────────
  console.log('\nPART 2 — SCRIPT WRITING\n');
  const entries = [];

  for (let i = 0; i < tools.length; i++) {
    const tool = tools[i];
    console.log(`Writing script for Tool ${i + 1}: ${tool.name}...`);

    const script = await writeScript(tool, hookDirection, ctaChoices[i]);
    console.log(`Script written (${script.split(' ').length} words)\n`);

    console.log(`Writing captions for ${tool.name}...`);
    const captions = await writeCaptions(tool, script);
    console.log('Captions written\n');

    entries.push({ tool, script, captions });
  }

  // ── Part 4: Log to Sheets ─────────────────────────────────────
  console.log('PART 4 — SHEETS LOGGING\n');
  await ensureTab();

  for (const entry of entries) {
    await logContent(entry);
    console.log(`[Sheets] Logged: ${entry.tool.name}`);
  }

  // ── Part 5: Summary email ─────────────────────────────────────
  if (!dryRun) {
    console.log('\nPART 5 — SUMMARY EMAIL\n');
    await sendSummaryEmail(entries);
  } else {
    console.log('\n[DryRun] Skipping email send');
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n${'═'.repeat(60)}`);
  console.log(`PIPELINE COMPLETE — ${elapsed}s`);
  console.log(`Sheet: https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SHEETS_ID}`);
  console.log('═'.repeat(60) + '\n');

  return entries;
}
