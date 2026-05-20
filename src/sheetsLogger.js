import { getSheetsClient } from './utils/auth.js';

const SHEET_ID = process.env.GOOGLE_SHEETS_ID;
const TAB = 'UGC Pipeline';

const COLUMNS = [
  'Date',
  'Tool Name',
  'Tool URL',
  'Affiliate Link',
  'Hook Used',
  'Script',
  'TikTok Caption',
  'Instagram Caption',
  'Hashtags',
  'Video Status',
  'TikTok Views',
  'Instagram Views',
  'Clicks',
  'Notes',
];

const COL = Object.fromEntries(COLUMNS.map((c, i) => [c, i]));

// ─── Retry with exponential backoff ──────────────────────────────────────────

async function withRetry(fn, maxRetries = 4) {
  let delay = 1500;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = err?.status || err?.code;
      if ((status === 429 || status === 503) && attempt < maxRetries) {
        console.warn(`  Rate limit, retrying in ${delay / 1000}s...`);
        await new Promise(r => setTimeout(r, delay));
        delay = Math.min(delay * 2, 20000);
      } else {
        throw err;
      }
    }
  }
}

// ─── Ensure the UGC Pipeline tab exists with correct headers ─────────────────

export async function ensureTab() {
  const sheets = getSheetsClient();

  // List existing sheets
  const meta = await withRetry(() =>
    sheets.spreadsheets.get({ spreadsheetId: SHEET_ID }),
  );
  const exists = meta.data.sheets.some(s => s.properties.title === TAB);

  if (!exists) {
    await withRetry(() =>
      sheets.spreadsheets.batchUpdate({
        spreadsheetId: SHEET_ID,
        requestBody: {
          requests: [{ addSheet: { properties: { title: TAB } } }],
        },
      }),
    );
    console.log(`[Sheets] Created tab "${TAB}"`);
  }

  // Check / write headers
  const res = await withRetry(() =>
    sheets.spreadsheets.values.get({
      spreadsheetId: SHEET_ID,
      range: `${TAB}!A1:N1`,
    }),
  );

  if (!res.data.values || res.data.values[0]?.[0] !== 'Date') {
    await withRetry(() =>
      sheets.spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: `${TAB}!A1`,
        valueInputOption: 'RAW',
        requestBody: { values: [COLUMNS] },
      }),
    );
    console.log(`[Sheets] Headers written`);
  } else {
    console.log(`[Sheets] Tab "${TAB}" ready`);
  }
}

// ─── Extract hashtag block from instagram caption ────────────────────────────

function extractHashtags(instagramCaption) {
  const lines = (instagramCaption || '').split('\n');
  return lines.filter(l => l.trim().startsWith('#')).join(' ').trim();
}

// ─── Append a single content row ─────────────────────────────────────────────
// Accepts either new shape { tool, content } or legacy { tool, script, captions }

export async function logContent({ tool, content, script, captions }) {
  const sheets = getSheetsClient();

  // Normalise to new shape
  const c = content || {
    hook: '',
    script: script || '',
    tiktok_caption: captions?.tiktok || '',
    instagram_caption: captions?.instagram || '',
    angle: '',
    word_count: 0,
  };

  const row = new Array(COLUMNS.length).fill('');

  row[COL['Date']] = new Date().toISOString().split('T')[0];
  row[COL['Tool Name']] = tool.name || '';
  row[COL['Tool URL']] = (tool.resolvedUrl || tool.url || '').split('?')[0]; // strip ref params
  row[COL['Affiliate Link']] = '';
  row[COL['Hook Used']] = c.hook || '';
  row[COL['Script']] = c.script || '';
  row[COL['TikTok Caption']] = c.tiktok_caption || '';
  row[COL['Instagram Caption']] = c.instagram_caption || '';
  row[COL['Hashtags']] = extractHashtags(c.instagram_caption);
  row[COL['Video Status']] = 'Script Ready';
  row[COL['TikTok Views']] = '';
  row[COL['Instagram Views']] = '';
  row[COL['Clicks']] = '';
  row[COL['Notes']] = c.angle ? `Angle: ${c.angle}` : '';

  await withRetry(() =>
    sheets.spreadsheets.values.append({
      spreadsheetId: SHEET_ID,
      range: `${TAB}!A:N`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [row] },
    }),
  );

  return row;
}

// ─── Standalone logger test ───────────────────────────────────────────────────

if (process.argv[1].includes('sheetsLogger')) {
  const tools = [
    { name: 'Voiser AI', url: 'https://voiser.ai' },
    { name: 'Insights by Omnia', url: 'https://www.useomnia.com' },
  ];

  const scripts = [
    `HOOK
You paste your script, hit one button, and a studio voiceover plays back in under 10 seconds.

PROBLEM
Hiring a voice actor is slow, expensive, and you have to wait days just to get a single draft back.

DEMO
Go to Voiser, paste your text into the box — could be an ad, a YouTube intro, anything. Then pick from over 140 languages and hundreds of voices. You can preview different ones in real time. When you find the right fit, hit generate. In about 8 seconds you have a clean, human-sounding audio file ready to download and drop straight into your video editor.

RESULT
Creators are cutting voiceover costs from 200 dollars per project down to basically zero, and doing it in minutes instead of days.

CTA
Link in bio to try it free.`,

    `HOOK
Google is losing. People are searching on ChatGPT, Perplexity, and Gemini now — and your business probably shows up nowhere.

PROBLEM
Most businesses have zero visibility in AI search results and have no idea how to fix it.

DEMO
You go to Omnia, drop in your website URL, and it analyzes how you appear across AI search engines. In under a minute it gives you a ranked action plan — specific fixes like "update your About page to include these exact phrases" or "add FAQ content covering these three questions your customers are asking AI right now."

RESULT
Businesses that follow the plan go from invisible in AI search to showing up consistently within weeks.

CTA
Comment AI and I'll send you the link.`,
  ];

  const captionSets = [
    {
      tiktok: `Paste your script, hit one button, studio voiceover in under 10 seconds. Comment AI for the link #aitools #automation #sidehustle #passiveincome #contentcreator`,
      instagram: `Paste your script, hit one button, and a studio voiceover plays back in under 10 seconds. Voiser AI gives you access to hundreds of voices across 140 languages with real-time preview and one-click generation. Creators are cutting voiceover costs from $200 per project down to basically zero, in minutes instead of days. Try it free — link in bio.

#aitools #automation #sidehustle #passiveincome #contentcreator #voiceover #videocreator #aivoice #creatortools`,
    },
    {
      tiktok: `Google is losing — and your business probably shows up nowhere in AI search. Comment AI for the link #aitools #automation #sidehustle #productivity #aiseo`,
      instagram: `Google is losing — people are searching on ChatGPT, Perplexity, and Gemini, and your business probably shows up nowhere. Omnia analyzes your website and shows exactly how you appear across AI search engines, then gives you a ranked action plan with specific fixes to change that. Businesses that follow the plan go from invisible to showing up consistently in AI search results within weeks. Drop your URL in and find out where you stand — link in bio.

#aitools #automation #sidehustle #productivity #aiseo #aimarketing #smallbusinesstools #passiveincome #searchvisibility #aigrowth`,
    },
  ];

  console.log('\n=== SHEETS LOGGER ===\n');
  await ensureTab();

  for (let i = 0; i < tools.length; i++) {
    const row = await logContent({
      tool: tools[i],
      script: scripts[i],
      captions: captionSets[i],
    });
    console.log(`[Sheets] Logged: ${tools[i].name} — Video Status: ${row[COL['Video Status']]}`);
  }

  console.log(`\n✓ Both tools logged to "${TAB}" tab`);
  console.log(`  Sheet: https://docs.google.com/spreadsheets/d/${SHEET_ID}`);
}
