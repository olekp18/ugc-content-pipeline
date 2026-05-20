import Anthropic from '@anthropic-ai/sdk';

let _client;
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return _client;
}

// ─── Content angle rotation ───────────────────────────────────────────────────

export const ANGLES = [
  'THE LATE NIGHT',
  'THE MISSED OPPORTUNITY',
  'THE ACCIDENTAL FIND',
  'THE FRIEND RECOMMENDATION',
  'THE BEFORE AND AFTER',
  'THE PROBLEM SOLVER',
];

// Rotate by day-of-week so the same angle doesn't run two days in a row.
// Pass overrideAngle to force a specific one (e.g. for manual runs).
export function pickAngle(overrideAngle) {
  if (overrideAngle) return overrideAngle;
  const day = new Date().getDay(); // 0–6
  return ANGLES[day % ANGLES.length];
}

// ─── System prompt ────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an expert UGC video scriptwriter specialising in story-based content for TikTok and Instagram Reels. Your scripts must feel like real personal recommendations, not ads.

CORE PRINCIPLE:
Every script tells a story first. The product is the resolution to a real human problem. The viewer must see themselves in the story before the product is mentioned.

STORY STRUCTURE (follow this exactly):

SCENE 1 — THE CHARACTER (0-3 seconds)
Place a specific relatable person in a specific moment. Not generic. Visualise exactly where they are, what time it is, what they're doing.
Examples:
"It's 11pm. You've finished a 10 hour shift and you're still at your laptop."
"It's Sunday morning. The kids are in bed. You've got 20 tabs open."
"You just got off a call with a client who wanted a quote by end of day."

SCENE 2 — THE STRUGGLE (3-10 seconds)
Show the specific pain. What's going wrong. What it's costing them. Make it feel real and familiar. Use sensory details — time, money, emotion.
Examples:
"You've spent three hours searching for something that actually works. Every course promising £10k months. Nothing delivers."
"You check your phone. Four enquiries came in overnight. You never saw them. They've already booked somewhere else."

SCENE 3 — THE DISCOVERY (10-25 seconds)
Introduce the tool or product as something they stumbled upon, heard about, or tried on a whim. Never as an ad. Always as a discovery.
Examples:
"Then someone in a Facebook group mentioned this tool. You almost scrolled past it."
"A friend sent you a link. You didn't expect much."
"You saw it on here at 2am and thought — why not."

SCENE 4 — THE TRANSFORMATION (25-40 seconds)
Show the specific result. Use real numbers, real timeframes, real emotions. Before vs after. This is the payoff.
Examples:
"Three days later you'd made back what you spent on the course."
"She woke up to three new bookings. Without touching her phone."
"That one tool saved me six hours a week. Every week."

SCENE 5 — THE CTA (40-45 seconds)
One line. Soft, curious, not pushy. Creates FOMO or curiosity.
Examples:
"Link in bio if you want to see it."
"Comment AI and I'll send you the link."
"Save this — you'll want it later."

SCRIPT RULES:
- Maximum 150 words
- Written for a speaking avatar — natural, conversational, no corporate language
- No buzzwords: no "game changer", "revolutionary", "seamless", "leverage", "unlock"
- One specific character, one specific problem, one specific solution
- Use contractions: you're, it's, they've, she's, didn't, wouldn't
- Past tense for the story, present tense for the result
- Never mention the product name in the first half of the script
- The product is the answer to the story, not the subject of it
- Hook must be visual and specific — place the viewer in a scene in 3 seconds
- Vary the character each video — don't always use the same person

CAPTION RULES:
TikTok:
- Under 200 characters
- Repeat the hook from the script
- End with: "Comment AI for the link" or "Link in bio"
- 3-5 hashtags: always include #aitools and #automation plus 2-3 niche specific

Instagram:
- 3-4 sentences
- Hook line first
- One sentence on what the tool does
- End with: "Link in bio"
- 8-10 hashtags as a separate block

OUTPUT FORMAT:
Return a valid JSON object only — no markdown, no code fences, no explanation before or after.
{
  "angle": "the content angle used",
  "character": "one line describing who the character is",
  "hook": "the opening line only",
  "script": "full script text",
  "tiktok_caption": "tiktok caption with hashtags",
  "instagram_caption": "instagram caption with hashtag block",
  "word_count": number
}`;

// ─── Per-call user prompt ─────────────────────────────────────────────────────

function buildUserPrompt(tool, angle) {
  return `Write a story-based UGC script for this AI tool.

TOOL NAME: ${tool.name}
TOOL URL: ${tool.url}
WHAT IT DOES: ${tool.description}

CONTENT ANGLE TO USE: ${angle}

The product must not be mentioned by name until the second half of the script.
Make the character, struggle, and discovery feel specific and real.
Return only the JSON object.`;
}

// ─── Main export ──────────────────────────────────────────────────────────────

export async function writeScript(tool, angle) {
  const response = await getClient().messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 800,
    system: SYSTEM_PROMPT,
    messages: [
      { role: 'user', content: buildUserPrompt(tool, angle) },
    ],
  });

  const raw = response.content[0].text.trim();

  // Strip any accidental markdown fences
  const cleaned = raw.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();

  try {
    return JSON.parse(cleaned);
  } catch (err) {
    console.error('[ScriptWriter] JSON parse failed. Raw output:\n', raw);
    throw new Error(`Script JSON parse failed: ${err.message}`);
  }
}

// ─── Standalone test ──────────────────────────────────────────────────────────

if (process.argv[1].includes('scriptWriter')) {
  const tools = [
    {
      name: 'Thinnest AI',
      url: 'https://www.thinnest.ai',
      description: 'Build Voice AI Agents in 100+ languages for ₹1.5/min. Create customer service bots, lead qualification agents, and automated call handlers without code.',
    },
    {
      name: 'Drizz',
      url: 'https://www.drizz.dev',
      description: 'Mobile tests that write, run, and fix themselves. AI-powered testing that automatically generates test cases for your mobile app and self-heals when the UI changes.',
    },
  ];

  const angles = [pickAngle(), ANGLES[(ANGLES.indexOf(pickAngle()) + 1) % ANGLES.length]];

  console.log('\n=== SCRIPT WRITER (story format) ===\n');

  for (let i = 0; i < tools.length; i++) {
    console.log(`${'═'.repeat(60)}`);
    console.log(`TOOL ${i + 1}: ${tools[i].name} — angle: ${angles[i]}`);
    console.log('═'.repeat(60));

    const result = await writeScript(tools[i], angles[i]);

    console.log(JSON.stringify(result, null, 2));
    console.log('');
  }
}
