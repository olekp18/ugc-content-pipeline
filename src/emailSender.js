import { getGmailClient } from './utils/auth.js';

const FROM = 'olek@adp-automations.com';
const TO = 'olek@adp-automations.com';

function buildEmailBody(date, entries) {
  const dateStr = new Date(date).toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  const toolSections = entries.map((e, i) => {
    const c = e.content || {};
    const toolUrl = (e.tool.resolvedUrl || e.tool.url || '').split('?')[0];
    const affiliateLine = e.tool.hasAffiliate
      ? `Affiliate: YES — check ${toolUrl} for affiliate/partner page`
      : `Affiliate: not detected — check manually`;

    return `
${'─'.repeat(60)}
TOOL ${i + 1}: ${e.tool.name}
URL: ${toolUrl}
${affiliateLine}
Angle: ${c.angle || '—'}
Character: ${c.character || '—'}
${'─'.repeat(60)}

HOOK:
${c.hook || ''}

SCRIPT:
${c.script || ''}

TIKTOK CAPTION:
${c.tiktok_caption || ''}

INSTAGRAM CAPTION:
${c.instagram_caption || ''}
`.trim();
  }).join('\n\n\n');

  return `UGC PIPELINE — DAILY SUMMARY
${dateStr}
${'═'.repeat(60)}

Today's pipeline ran successfully. 2 scripts are ready.

${toolSections}


${'═'.repeat(60)}
NEXT STEPS
${'═'.repeat(60)}

1. Generate videos in HeyGen using the scripts above
2. Upload to Publer and schedule for 7am and 6pm UK time
3. Add affiliate links to the sheet once confirmed
4. Update "Video Status" column as you progress

Sheet: https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SHEETS_ID}
`;
}

function encodeEmail(subject, body) {
  const message = [
    `From: ${FROM}`,
    `To: ${TO}`,
    `Subject: ${subject}`,
    'Content-Type: text/plain; charset=UTF-8',
    'MIME-Version: 1.0',
    '',
    body,
  ].join('\r\n');

  return Buffer.from(message)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}


export async function sendSummaryEmail(entries) {
  const gmail = getGmailClient();
  const now = new Date();

  const subject = `UGC Pipeline — Today's 2 Scripts Ready (${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })})`;

  const body = buildEmailBody(now, entries);
  const raw = encodeEmail(subject, body);

  const res = await gmail.users.messages.send({
    userId: 'me',
    requestBody: { raw },
  });

  console.log(`[Email] Summary sent → ${TO} (message ID: ${res.data.id})`);
  return res.data.id;
}
