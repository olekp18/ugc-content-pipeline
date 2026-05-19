import Anthropic from '@anthropic-ai/sdk';

let _client;
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return _client;
}

const SYSTEM_PROMPT = `You write TikTok and Instagram captions for a UGC account about AI tools and money-making systems.

TIKTOK CAPTION RULES:
- Under 150 characters total
- Repeat the hook from the script (shortened if needed)
- End with: "Comment AI for the link"
- 3–5 hashtags on the same line: always include #aitools #automation and pick 2–3 from #sidehustle #productivity #passiveincome plus one niche-specific tag
- No emojis unless they replace punctuation naturally

INSTAGRAM CAPTION RULES:
- 3–4 sentences
- Hook line first (can match or vary slightly from the script hook)
- One sentence describing what the tool does
- One sentence on the result or benefit
- End the last sentence with: "Link in bio"
- Then a blank line, then 8–10 hashtags as a separate block
- No emojis in the caption body

Return in this exact format — nothing else:

TIKTOK:
[caption here]

INSTAGRAM:
[caption here]`;

function buildPrompt(tool, script) {
  return `Write TikTok and Instagram captions for this video.

TOOL: ${tool.name}
URL: ${tool.url}

SCRIPT:
${script}

Follow the caption rules exactly.`;
}

export async function writeCaptions(tool, script) {
  const response = await getClient().messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 500,
    system: SYSTEM_PROMPT,
    messages: [
      { role: 'user', content: buildPrompt(tool, script) },
    ],
  });

  const raw = response.content[0].text.trim();

  // Parse the two sections
  const tiktokMatch = raw.match(/TIKTOK:\n([\s\S]*?)(?=\nINSTAGRAM:)/);
  const instaMatch = raw.match(/INSTAGRAM:\n([\s\S]*?)$/);

  return {
    tiktok: tiktokMatch ? tiktokMatch[1].trim() : raw,
    instagram: instaMatch ? instaMatch[1].trim() : raw,
    raw,
  };
}

// ─── Standalone test ──────────────────────────────────────────────────────────

if (process.argv[1].includes('captionWriter')) {
  const tools = [
    { name: 'Voiser AI', url: 'https://voiser.ai' },
    { name: 'Insights by Omnia', url: 'https://www.useomnia.com' },
  ];

  // Approved scripts (with Omnia result stat softened per review)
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

  console.log('\n=== CAPTION WRITER ===\n');

  for (let i = 0; i < tools.length; i++) {
    const captions = await writeCaptions(tools[i], scripts[i]);

    console.log(`${'═'.repeat(60)}`);
    console.log(`${tools[i].name.toUpperCase()}`);
    console.log(`${'═'.repeat(60)}\n`);
    console.log('── TIKTOK CAPTION ──');
    console.log(captions.tiktok);
    console.log(`\nCharacter count: ${captions.tiktok.split('\n')[0].length} chars (first line)\n`);
    console.log('── INSTAGRAM CAPTION ──');
    console.log(captions.instagram);
    console.log('');
  }
}
