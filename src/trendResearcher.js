import axios from 'axios';
import * as cheerio from 'cheerio';
import xml2js from 'xml2js';
import { google } from 'googleapis';

// ─── helpers ─────────────────────────────────────────────────────────────────

const sleep = ms => new Promise(r => setTimeout(r, ms));

const http = axios.create({
  timeout: 15000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
  },
});

const NON_TOOL_DOMAINS = new Set([
  'reddit.com', 'redd.it', 'i.redd.it', 'v.redd.it', 'imgur.com',
  'youtube.com', 'youtu.be', 'twitter.com', 'x.com', 'tiktok.com',
  'instagram.com', 'facebook.com', 'linkedin.com', 'medium.com',
  'substack.com', 'google.com', 'apple.com', 'microsoft.com',
]);

function isToolUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.replace(/^www\./, '');
    return !NON_TOOL_DOMAINS.has(host) && host.includes('.') && !host.endsWith('.jpg') && !host.endsWith('.png');
  } catch (_) { return false; }
}

function hostnameToName(urlStr) {
  try {
    const host = new URL(urlStr).hostname.replace(/^www\./, '');
    const base = host.split('.')[0];
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch (_) { return null; }
}

// ─── Resolve PH redirect → real tool URL ─────────────────────────────────────

async function resolveToolUrl(redirectUrl) {
  try {
    const res = await http.get(redirectUrl, {
      maxRedirects: 5,
      validateStatus: s => s < 400,
    });
    // axios follows redirects; final URL is in res.request.res.responseUrl
    const finalUrl = res.request?.res?.responseUrl || res.config?.url || redirectUrl;
    if (finalUrl && !finalUrl.includes('producthunt.com')) return finalUrl;
  } catch (_) {}
  return null;
}

// ─── Product Hunt Atom feed ──────────────────────────────────────────────────

async function fetchProductHuntAI() {
  const tools = [];
  try {
    const res = await http.get('https://www.producthunt.com/feed?category=artificial-intelligence', {
      headers: { Accept: 'application/atom+xml, application/xml, text/xml' },
    });
    const parsed = await xml2js.parseStringPromise(res.data, { explicitArray: false });

    const feed = parsed?.feed;
    if (!feed) { console.warn('[ProductHunt] Unexpected feed structure'); return tools; }

    const entries = feed.entry;
    const list = Array.isArray(entries) ? entries : (entries ? [entries] : []);
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;

    for (const entry of list) {
      const pubDate = new Date(entry.published);
      if (pubDate.getTime() < cutoff) continue;

      const title = entry.title?.trim();
      let phUrl = '';
      if (Array.isArray(entry.link)) {
        phUrl = entry.link.find(l => l.$?.rel === 'alternate')?.$?.href || entry.link[0]?.$?.href || '';
      } else {
        phUrl = entry.link?.$?.href || '';
      }

      const rawContent = typeof entry.content === 'string' ? entry.content : entry.content?._ || '';
      const description = cheerio.load(rawContent)('body').text().trim().replace(/\s+/g, ' ').slice(0, 300);

      // The /r/p/... link is the redirect to the actual tool website
      const redirectMatch = rawContent.match(/href="(https:\/\/www\.producthunt\.com\/r\/p\/[^"]+)"/);
      const phRedirect = redirectMatch ? redirectMatch[1] : null;

      if (title && phUrl) {
        tools.push({
          name: title,
          url: phRedirect || phUrl, // will resolve later
          phRedirect,
          phUrl,
          description,
          source: 'producthunt',
          launchedRecently: true,
          pubDate: pubDate.toISOString(),
        });
      }
    }

    // Resolve redirect URLs to real tool websites (batch, with concurrency limit)
    console.log(`[ProductHunt] Resolving ${tools.length} tool URLs...`);
    for (const tool of tools) {
      if (tool.phRedirect) {
        const resolved = await resolveToolUrl(tool.phRedirect);
        if (resolved) {
          tool.url = resolved;
          tool.resolvedUrl = resolved;
        }
        await sleep(200);
      }
    }
  } catch (err) {
    console.warn('[ProductHunt] Feed fetch failed:', err.message);
  }
  return tools;
}

// ─── Reddit — tool-link posts only ──────────────────────────────────────────

const SUBREDDITS = ['artificial', 'ChatGPT', 'productivity', 'sidehustle', 'passive_income'];

// Keywords that indicate someone is sharing/recommending a tool
const TOOL_TITLE_SIGNALS = [
  'tool', 'app', 'software', 'platform', 'just launched', 'i built', 'we built',
  'discovered', 'found this', 'check out', 'try this', 'free ai', 'ai tool',
  'automate', 'automation', 'workflow', 'generate', 'ai for', 'using ai',
  'save time', 'make money', 'side hustle', 'passive income', 'ai agent',
];

async function fetchRedditTools() {
  const tools = [];
  for (const sub of SUBREDDITS) {
    try {
      await sleep(1200);
      const res = await http.get(`https://www.reddit.com/r/${sub}/top.json?t=day&limit=50`, {
        headers: { Accept: 'application/json' },
      });
      const children = res.data?.data?.children ?? [];
      const cutoff = Date.now() / 1000 - 48 * 60 * 60;
      let found = 0;

      for (const { data: post } of children) {
        if (post.created_utc < cutoff) continue;
        if (post.score < 30) continue;

        const titleLower = post.title.toLowerCase();
        const hasSignal = TOOL_TITLE_SIGNALS.some(s => titleLower.includes(s));

        // Strategy 1: post URL is a real tool website
        if (isToolUrl(post.url)) {
          const name = hostnameToName(post.url);
          if (name) {
            tools.push({
              name,
              url: `https://${new URL(post.url).hostname}`,
              description: post.title,
              source: 'reddit',
              subreddit: sub,
              score: post.score,
              launchedRecently: false,
            });
            found++;
            continue;
          }
        }

        // Strategy 2: self-post with tool signal and a URL in the body
        if (hasSignal && post.selftext) {
          const urlMatch = post.selftext.match(/https?:\/\/[^\s)>\]"]+\.[a-z]{2,}/gi) || [];
          for (const rawUrl of urlMatch) {
            if (isToolUrl(rawUrl)) {
              tools.push({
                name: hostnameToName(rawUrl) || post.title.slice(0, 40),
                url: `https://${new URL(rawUrl).hostname}`,
                description: post.title,
                source: 'reddit',
                subreddit: sub,
                score: post.score,
                launchedRecently: false,
              });
              found++;
              break;
            }
          }
        }
      }
      console.log(`[Reddit] r/${sub}: ${children.length} posts → ${found} tools extracted`);
    } catch (err) {
      console.warn(`[Reddit] r/${sub} failed:`, err.message);
    }
  }
  return tools;
}

// ─── Affiliate check ─────────────────────────────────────────────────────────

async function hasAffiliateProgram(toolUrl) {
  const keywords = ['affiliate', 'referral', 'partner program', 'commission', 'revenue share', 'refer a friend'];
  try {
    const res = await http.get(toolUrl, { timeout: 8000 });
    const $ = cheerio.load(res.data);
    const links = $('a').map((_, el) => $(el).attr('href') || '').get().join(' ').toLowerCase();
    const footerText = $('footer, nav').text().toLowerCase();
    return keywords.some(k => links.includes(k) || footerText.includes(k));
  } catch (_) {
    return false;
  }
}

// ─── Google Sheets — tools covered in last 30 days ───────────────────────────

async function getCoveredTools() {
  const covered = new Set();
  try {
    const auth = new google.auth.OAuth2(
      process.env.GMAIL_CLIENT_ID,
      process.env.GMAIL_CLIENT_SECRET,
    );
    auth.setCredentials({ refresh_token: process.env.GMAIL_REFRESH_TOKEN });
    const sheets = google.sheets({ version: 'v4', auth });

    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEETS_ID,
      range: 'UGC Pipeline!A:B',
    });

    const rows = res.data.values || [];
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;

    for (const row of rows.slice(1)) {
      const [dateStr, toolName] = row;
      if (!dateStr || !toolName) continue;
      const d = new Date(dateStr);
      if (!isNaN(d.getTime()) && d.getTime() > cutoff) {
        covered.add(toolName.toLowerCase().trim());
      }
    }
    console.log(`[Sheets] ${covered.size} tools covered in last 30 days`);
  } catch (err) {
    // Sheet tab may not exist yet on first run — not fatal
    console.log('[Sheets] No existing sheet data (first run or tab missing)');
  }
  return covered;
}

// ─── Scoring ─────────────────────────────────────────────────────────────────

async function scoreTools(candidates, coveredTools) {
  // Merge duplicates by normalised name
  const seen = new Map();
  for (const c of candidates) {
    const key = c.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (seen.has(key)) {
      const ex = seen.get(key);
      ex.sourceCount = (ex.sourceCount || 1) + 1;
      ex.redditScore = (ex.redditScore || 0) + (c.score || 0);
    } else {
      seen.set(key, { ...c, sourceCount: 1, redditScore: c.score || 0 });
    }
  }

  const scored = [];
  for (const tool of seen.values()) {
    const nameKey = tool.name.toLowerCase().trim();

    if (coveredTools.has(nameKey)) {
      console.log(`[Score] Skipping "${tool.name}" — already covered`);
      continue;
    }

    let points = 0;
    const reasons = [];

    if (tool.launchedRecently) {
      points += 2;
      reasons.push('launched in last 7 days (+2)');
    }
    if (tool.sourceCount > 1) {
      points += 2;
      reasons.push(`mentioned ${tool.sourceCount}× across sources (+2)`);
    }
    if (tool.redditScore > 200) {
      points += 1;
      reasons.push(`Reddit traction ${tool.redditScore} upvotes (+1)`);
    }

    // Affiliate check — only against resolved tool URLs, not PH pages
    let hasAffiliate = false;
    const checkUrl = tool.resolvedUrl || (!tool.phUrl ? tool.url : null);
    if (checkUrl && isToolUrl(checkUrl) && !checkUrl.includes('producthunt.com')) {
      hasAffiliate = await hasAffiliateProgram(checkUrl);
      if (hasAffiliate) { points += 3; reasons.push('has affiliate programme (+3)'); }
    }

    scored.push({ ...tool, points, reasons, hasAffiliate });
  }

  return scored.sort((a, b) => b.points - a.points);
}

// ─── Main export ──────────────────────────────────────────────────────────────

export async function runTrendResearch() {
  console.log('\n=== TREND RESEARCHER ===\n');

  const [phTools, redditTools, coveredTools] = await Promise.all([
    fetchProductHuntAI(),
    fetchRedditTools(),
    getCoveredTools(),
  ]);

  console.log(`\n[ProductHunt] ${phTools.length} AI tools launched in last 7 days`);
  console.log(`[Reddit] ${redditTools.length} tools extracted from posts\n`);

  const allCandidates = [...phTools, ...redditTools];
  console.log(`[Research] ${allCandidates.length} total candidates\n`);

  const scored = await scoreTools(allCandidates, coveredTools);

  console.log('── Scored leaderboard ──');
  scored.slice(0, 10).forEach((t, i) => {
    const why = t.reasons.length ? t.reasons.join(', ') : 'base candidate';
    console.log(`${i + 1}. ${t.name} — ${t.points}pts | ${why}`);
    console.log(`   ${t.url}`);
  });

  const top2 = scored.slice(0, 2);

  console.log('\n══════════════════════════════');
  console.log("TODAY'S 2 TOOLS");
  console.log('══════════════════════════════\n');

  top2.forEach((t, i) => {
    console.log(`TOOL ${i + 1}: ${t.name}`);
    console.log(`  Tool URL:  ${t.resolvedUrl || t.url}`);
    if (t.phUrl) console.log(`  PH Page:   ${t.phUrl}`);
    console.log(`  Score:     ${t.points} points`);
    console.log(`  Why:       ${t.reasons.length ? t.reasons.join(' | ') : 'highest available'}`);
    console.log(`  Affiliate: ${t.hasAffiliate ? 'YES — find affiliate link on tool site' : 'Not detected on site'}`);
    console.log(`  Source:    ${t.source}${t.subreddit ? ` (r/${t.subreddit})` : ''}`);
    console.log(`  Desc:      ${t.description?.slice(0, 150)}`);
    console.log('');
  });

  return top2;
}

// Standalone run
if (process.argv[1].includes('trendResearcher')) {
  runTrendResearch().catch(console.error);
}
