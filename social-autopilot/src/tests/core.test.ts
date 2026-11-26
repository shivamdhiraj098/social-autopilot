import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGenerationPrompt, enforceXLength } from '../generator.js';
import { filterUnseenTrends } from '../history.js';
import { parsePersonaMarkdown, serializePersonaMarkdown } from '../persona.js';
import { buildLinkedInPostPayload, checkLinkedInTokenExpiry } from '../publishers/linkedin.js';
import { buildXIntentUrl } from '../publishers/x.js';
import { parseRssOrAtomFeed } from '../trends.js';
import type { RunHistoryEntry, TrendItem } from '../types.js';

test('persona.md frontmatter and body round-trip cleanly', () => {
  const sample = `---
name: "Aarav"
geo: "in"
niche: "Indian D2C marketing & Gen AI tools"
subreddits:
  - marketing
  - StartUpIndia
rssFeeds:
  - https://inc42.com/feed/
includeGoogleTrends: true
includeHackerNews: false
linkedinMaxChars: 1100
xMaxChars: 260
maxHashtags: 2
---

## Who I Am
Marketing strategist building with Gen AI.`;

  const parsed = parsePersonaMarkdown(sample);
  assert.equal(parsed.config.name, 'Aarav');
  assert.equal(parsed.config.geo, 'IN');
  assert.deepEqual(parsed.config.subreddits, ['marketing', 'StartUpIndia']);
  assert.deepEqual(parsed.config.rssFeeds, ['https://inc42.com/feed/']);
  assert.equal(parsed.config.includeGoogleTrends, true);
  assert.equal(parsed.config.includeHackerNews, false);
  assert.equal(parsed.config.linkedinMaxChars, 1100);
  assert.equal(parsed.config.xMaxChars, 260);
  assert.equal(parsed.config.maxHashtags, 2);
  assert.match(parsed.body, /Marketing strategist building with Gen AI/);

  const serialized = serializePersonaMarkdown(parsed.config, parsed.body);
  const reparsed = parsePersonaMarkdown(serialized);
  assert.deepEqual(reparsed.config, parsed.config);
  assert.equal(reparsed.body, parsed.body);
});

test('parseRssOrAtomFeed parses Google Trends RSS and Atom feeds cleanly', () => {
  const googleRss = `<rss><channel>
    <item>
      <title><![CDATA[Zomato Blinkit Campaign]]></title>
      <link>https://trends.google.com/trending?geo=IN</link>
      <ht:approx_traffic>20K+</ht:approx_traffic>
      <ht:news_item_title>Zomato &amp; Blinkit launch viral billboard swap</ht:news_item_title>
      <ht:news_item_url>https://example.com/zomato-blinkit</ht:news_item_url>
    </item>
  </channel></rss>`;

  const gtItems = parseRssOrAtomFeed(googleRss, 'Google Trends (IN)', 'google-trends', 5);
  assert.equal(gtItems.length, 1);
  assert.equal(gtItems[0].title, 'Zomato Blinkit Campaign');
  assert.equal(gtItems[0].url, 'https://example.com/zomato-blinkit');
  assert.match(gtItems[0].summary, /20K\+/);
  assert.match(gtItems[0].summary, /Zomato & Blinkit/);

  const atomXml = `<feed>
    <entry>
      <title>New Gen AI Ad Studio on Product Hunt</title>
      <link rel="alternate" href="https://www.producthunt.com/posts/ai-ad-studio" />
      <summary>&lt;p&gt;Generate social ad variations in seconds.&lt;/p&gt;</summary>
    </entry>
  </feed>`;

  const atomItems = parseRssOrAtomFeed(atomXml, 'producthunt.com', 'rss', 5);
  assert.equal(atomItems.length, 1);
  assert.equal(atomItems[0].url, 'https://www.producthunt.com/posts/ai-ad-studio');
  assert.equal(atomItems[0].summary, 'Generate social ad variations in seconds.');
});

test('filterUnseenTrends excludes recent published topics but ignores dry runs', () => {
  const trends: TrendItem[] = [
    {
      id: '1',
      title: 'Swiggy Instamart Meme Campaign',
      url: 'https://inc42.com/swiggy-meme',
      source: 'inc42.com',
      sourceType: 'rss',
      summary: 'Breakdown',
    },
    {
      id: '2',
      title: 'New AI Video Editor for Reels',
      url: 'https://www.producthunt.com/posts/ai-reels',
      source: 'producthunt.com',
      sourceType: 'rss',
      summary: 'Launch',
    },
  ];

  const history: RunHistoryEntry[] = [
    {
      timestamp: new Date().toISOString(),
      dryRun: false,
      trend: {
        title: 'Swiggy Instamart Meme Campaign',
        url: 'https://inc42.com/swiggy-meme',
        source: 'inc42.com',
        angle: 'Timing',
      },
      content: { linkedinPost: 'a', xPost: 'b', modelUsed: 'gemini-2.5-flash' },
      publish: {
        linkedin: { platform: 'linkedin', status: 'published', message: 'ok' },
        x: { platform: 'x', status: 'published', message: 'ok' },
      },
    },
    {
      timestamp: new Date().toISOString(),
      dryRun: true,
      trend: {
        title: 'New AI Video Editor for Reels',
        url: 'https://www.producthunt.com/posts/ai-reels',
        source: 'producthunt.com',
        angle: 'Speed',
      },
      content: { linkedinPost: 'a', xPost: 'b', modelUsed: 'gemini-2.5-flash' },
      publish: {
        linkedin: { platform: 'linkedin', status: 'dry-run', message: 'ok' },
        x: { platform: 'x', status: 'dry-run', message: 'ok' },
      },
    },
  ];

  const unseen = filterUnseenTrends(trends, history);
  assert.equal(unseen.length, 1);
  assert.equal(unseen[0].title, 'New AI Video Editor for Reels');
});

test('enforceXLength keeps posts strictly <= 280 chars cleanly', () => {
  const longText =
    'Indian D2C brands are winning social media right now because they treat cultural moments like a 24-hour sprint instead of a 3-month agency retainer. Pair that speed with Gen AI creative testing and a 3-person team can out-market legacy giants effortlessly. #Marketing #GenAI #IndiaStartups #SocialMediaStrategy';
  const trimmed = enforceXLength(longText, 280);
  assert.ok(trimmed.length <= 280, `Expected <= 280, got ${trimmed.length}`);
  assert.ok(!trimmed.includes('#SocialMediaStrategy'));
});

test('LinkedIn payload builder, token expiry check, prompt builder, and X intent URL', () => {
  const payload = buildLinkedInPostPayload('abc123', 'Hello LinkedIn!');
  assert.equal(payload.author, 'urn:li:person:abc123');
  assert.equal(payload.visibility, 'PUBLIC');
  assert.equal(payload.lifecycleState, 'PUBLISHED');

  const soon = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const soonCheck = checkLinkedInTokenExpiry(soon);
  assert.equal(soonCheck.expired, false);
  assert.match(soonCheck.warning ?? '', /expires in/i);

  const past = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const pastCheck = checkLinkedInTokenExpiry(past);
  assert.equal(pastCheck.expired, true);

  const intent = buildXIntentUrl('Great AI campaign insight!');
  assert.equal(intent, 'https://x.com/intent/tweet?text=Great%20AI%20campaign%20insight!');

  const persona = parsePersonaMarkdown('---\nname: "Test"\ngeo: "IN"\n---\nMy voice.');
  const prompt = buildGenerationPrompt(persona, [
    {
      id: '1',
      title: 'Test Trend',
      url: 'https://example.com',
      source: 'inc42.com',
      sourceType: 'rss',
      summary: 'Summary',
    },
  ]);
  assert.match(prompt, /Primary Region: IN/);
  assert.match(prompt, /\[1\] Source: inc42\.com/);
});
