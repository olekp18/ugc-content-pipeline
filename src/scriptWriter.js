import Anthropic from '@anthropic-ai/sdk';

let _client;
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return _client;
}

const SYSTEM_PROMPT = `You write short video scripts for a TikTok/Instagram account about AI tools and money-making systems.

SCRIPT STRUCTURE (strictly follow timing):
- HOOK (0–3s): Stop the scroll. Pick from approved hooks or a strong variation. Must create curiosity in 3 seconds or less.
- PROBLEM (3–8s): One sentence. The exact pain point this tool solves.
- DEMO (8–25s): What the tool does step by step, as if showing it on screen. Be specific. Use numbers. "You paste your URL, hit go, and in 8 seconds it gives you..."
- RESULT (25–35s): Specific outcome. Time saved, money made, problem solved. Always include a number.
- CTA (35–45s): One of: "Link in bio to try it free" / "Comment AI and I'll send you the link" / "Save this so you don't forget it"

RULES:
- Under 150 words total
- Natural, conversational — written for a speaking avatar
- No buzzwords: never use "game changer", "revolutionary", "leverage", "seamless", "groundbreaking", "transform", "powerful"
- One tool per script only
- No hashtags, no emojis
- Label each section: HOOK / PROBLEM / DEMO / RESULT / CTA

Return only the script. No preamble, no explanation, no word count note.`;

function buildUserPrompt(tool, hookDirection, ctaVariant) {
  return `Write a video script for this AI tool.

TOOL NAME: ${tool.name}
TOOL URL: ${tool.url}
WHAT IT DOES: ${tool.description}

HOOK DIRECTION: ${hookDirection}

CTA TO USE: ${ctaVariant}

Follow the script structure exactly. Under 150 words.`;
}

export async function writeScript(tool, hookDirection, ctaVariant) {
  const response = await getClient().messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 600,
    system: SYSTEM_PROMPT,
    messages: [
      { role: 'user', content: buildUserPrompt(tool, hookDirection, ctaVariant) },
    ],
  });

  const script = response.content[0].text.trim();
  return script;
}

// ─── Hook and CTA rotation ────────────────────────────────────────────────────

const HOOKS = [
  'Nobody is talking about this AI tool yet',
  'I replaced [task] with this AI in 10 minutes',
  'This feels like cheating but it\'s completely free',
  'Most people waste hours doing this manually',
];

const CTAS = [
  'Link in bio to try it free',
  'Comment AI and I\'ll send you the link',
  'Save this so you don\'t forget it',
];

// Pick hook/CTA that avoids repeating the previous run's choice
export function pickHook(previousHook) {
  return HOOKS.find(h => h !== previousHook) || HOOKS[0];
}

export function pickCta(previousCta) {
  return CTAS.find(c => c !== previousCta) || CTAS[0];
}

// ─── Standalone test ──────────────────────────────────────────────────────────

if (process.argv[1].includes('scriptWriter')) {
  const tools = [
    {
      name: 'Voiser AI',
      url: 'https://voiser.ai',
      description: 'Human-like AI voiceovers in 140+ languages. Paste text, pick a voice, get studio-quality audio in seconds.',
    },
    {
      name: 'Insights by Omnia',
      url: 'https://www.useomnia.com',
      description: 'Step-by-step action plans to improve your visibility in AI search results — ChatGPT, Perplexity, Gemini.',
    },
  ];

  const hookDirections = [
    'A reveal moment — someone pastes their script text, picks a voice, hits generate, and a perfect voiceover plays back in under 10 seconds. Make it feel like magic the first time you see it.',
    'Google is dying. Searches are moving to AI — ChatGPT, Perplexity, Gemini. Most businesses have no idea how to show up there. This tool tells you exactly what to fix.',
  ];

  const ctas = ['Link in bio to try it free', 'Comment AI and I\'ll send you the link'];

  console.log('\n=== SCRIPT WRITER ===\n');

  for (let i = 0; i < tools.length; i++) {
    console.log(`\n${'─'.repeat(60)}`);
    console.log(`SCRIPT ${i + 1}: ${tools[i].name}`);
    console.log('─'.repeat(60));
    const script = await writeScript(tools[i], hookDirections[i], ctas[i]);
    console.log(script);
    console.log('');
  }
}
