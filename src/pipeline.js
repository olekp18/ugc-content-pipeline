import { runTrendResearch } from './trendResearcher.js';
import { writeScript, pickAngle, ANGLES } from './scriptWriter.js';
import { ensureTab, logContent } from './sheetsLogger.js';
import { sendSummaryEmail } from './emailSender.js';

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

  // Pick two different angles for the day so the pair feels varied
  const angle0 = pickAngle();
  const angle1 = ANGLES[(ANGLES.indexOf(angle0) + 1) % ANGLES.length];
  const angles = [angle0, angle1];

  // ── Parts 2+3: Script + Captions (single Claude call per tool) ──
  console.log('\nPART 2 — SCRIPT + CAPTION WRITING\n');
  const entries = [];

  for (let i = 0; i < tools.length; i++) {
    const tool = tools[i];
    console.log(`[${i + 1}/2] ${tool.name} — angle: ${angles[i]}`);

    const content = await writeScript(tool, angles[i]);
    console.log(`  ✓ Script (${content.word_count} words) | hook: "${content.hook.slice(0, 60)}..."`);

    entries.push({ tool, content });
  }

  // ── Part 4: Log to Sheets ─────────────────────────────────────
  console.log('\nPART 4 — SHEETS LOGGING\n');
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
