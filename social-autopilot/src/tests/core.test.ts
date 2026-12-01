import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import test from 'node:test';
import { extractReadableArticleText } from '../article.js';
import {
  DEFAULT_CHANNELS_PATH,
  getPillarForDate,
  parseChannelsMarkdown,
  WEEKLY_PILLARS,
} from '../calendar.js';
import {
  buildGenerationPrompt,
  enforceXLength,
  formatLinkedInPost,
  stripJsonCodeFences,
} from '../generator.js';
import { filterUnseenTrends, getIstDateKey, hasPublishedToday } from '../history.js';
import { parsePersonaMarkdown, serializePersonaMarkdown } from '../persona.js';
import { parseEnvBool } from '../pipeline.js';
import {
  buildLinkedInPostPayload,
  buildMakeWebhookPayload,
  checkLinkedInTokenExpiry,
  publishToLinkedIn,
} from '../publishers/linkedin.js';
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

test('filterUnseenTrends excludes published topics but ignores dry runs and failed runs', () => {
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
    {
      id: '3',
      title: 'Zepto Billboard Campaign',
      url: 'https://inc42.com/zepto-billboard',
      source: 'inc42.com',
      sourceType: 'rss',
      summary: 'Failed previous run',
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
      content: { linkedinPost: 'a', xPost: 'b', modelUsed: 'gemini-3.8-flash' },
      publish: {
        linkedin: { platform: 'linkedin', status: 'published', message: 'ok' },
        x: { platform: 'x', status: 'skipped', message: 'skipped' },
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
      content: { linkedinPost: 'a', xPost: 'b', modelUsed: 'gemini-3.8-flash' },
      publish: {
        linkedin: { platform: 'linkedin', status: 'dry-run', message: 'ok' },
        x: { platform: 'x', status: 'skipped', message: 'skipped' },
      },
    },
    {
      timestamp: new Date().toISOString(),
      dryRun: false,
      trend: {
        title: 'Zepto Billboard Campaign',
        url: 'https://inc42.com/zepto-billboard',
        source: 'inc42.com',
        angle: 'OOH',
      },
      content: { linkedinPost: 'a', xPost: 'b', modelUsed: 'gemini-3.8-flash' },
      publish: {
        linkedin: { platform: 'linkedin', status: 'failed', message: 'HTTP 410' },
        x: { platform: 'x', status: 'skipped', message: 'skipped' },
      },
    },
  ];

  const unseen = filterUnseenTrends(trends, history);
  assert.equal(unseen.length, 2);
  assert.deepEqual(
    unseen.map((t) => t.title),
    ['New AI Video Editor for Reels', 'Zepto Billboard Campaign']
  );
});

test('enforceXLength, stripJsonCodeFences, and parseEnvBool behave deterministically', () => {
  const longText =
    'Indian D2C brands are winning social media right now because they treat cultural moments like a 24-hour sprint instead of a 3-month agency retainer. Pair that speed with Gen AI creative testing and a 3-person team can out-market legacy giants effortlessly. #Marketing #GenAI #IndiaStartups #SocialMediaStrategy';
  const trimmed = enforceXLength(longText, 280);
  assert.ok(trimmed.length <= 280, `Expected <= 280, got ${trimmed.length}`);
  assert.ok(!trimmed.includes('#SocialMediaStrategy'));

  assert.equal(stripJsonCodeFences('```json\n{"a":1}\n```'), '{"a":1}');
  assert.equal(stripJsonCodeFences('{"a":1}'), '{"a":1}');

  const withTrailingQ =
    'Chime built its social team in-house.\n\nSpeed beats big agency retainers.\n\nWhat do you think?\n\n#Marketing';
  const cleanedPost = formatLinkedInPost(withTrailingQ);
  assert.equal(
    cleanedPost,
    'Chime built its social team in-house.\n\nSpeed beats big agency retainers.\n\n#Marketing'
  );
  assert.ok(!cleanedPost.includes('What do you think?'));

  assert.equal(parseEnvBool('true'), true);
  assert.equal(parseEnvBool(' TRUE '), true);
  assert.equal(parseEnvBool('1'), true);
  assert.equal(parseEnvBool('false'), false);
  assert.equal(parseEnvBool(''), false);
  assert.equal(parseEnvBool(undefined, false), false);
  assert.equal(parseEnvBool(undefined, true), true);

  // Verify IST same-day duplicate guard
  const now = new Date('2026-11-28T05:43:00Z'); // 11:13 AM IST on Nov 28
  assert.equal(getIstDateKey(now), '2026-11-28');
  const prevDayOnly: RunHistoryEntry[] = [
    {
      timestamp: '2026-11-27T13:24:09Z', // 6:54 PM IST on Nov 27
      dryRun: false,
      trend: { title: 'Old', url: 'https://example.com', source: 'inc42.com', angle: 'a' },
      content: { linkedinPost: 'a', xPost: 'b', modelUsed: 'gemini-3.8-flash' },
      publish: {
        linkedin: { platform: 'linkedin', status: 'published', message: 'ok' },
        x: { platform: 'x', status: 'skipped', message: 'skipped' },
      },
    },
  ];
  assert.equal(hasPublishedToday(prevDayOnly, now), false);
  const sameDayPublished: RunHistoryEntry[] = [
    { ...prevDayOnly[0], timestamp: '2026-11-28T04:17:00Z' }, // 9:47 AM IST on Nov 28
  ];
  assert.equal(hasPublishedToday(sameDayPublished, now), true);
});

test('LinkedIn payload builders, token expiry check, prompt builder, and X intent URL', () => {
  const payload = buildLinkedInPostPayload('abc123', 'Hello LinkedIn!');
  assert.equal(payload.author, 'urn:li:person:abc123');
  assert.equal(payload.visibility, 'PUBLIC');
  assert.equal(payload.lifecycleState, 'PUBLISHED');

  const hookPayload = buildMakeWebhookPayload('  Post body  ', {
    trendTitle: 'Campaign X',
    trendUrl: 'https://example.com/x',
  });
  assert.equal(hookPayload.text, 'Post body');
  assert.equal(hookPayload.trendTitle, 'Campaign X');
  assert.equal(hookPayload.source, 'social-autopilot');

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
  const pillar = getPillarForDate(new Date('2026-11-30T05:00:00Z')); // Monday IST
  const prompt = buildGenerationPrompt(
    persona,
    [
      {
        id: '1',
        title: 'Test Trend',
        url: 'https://example.com',
        source: 'SocialSamosa',
        sourceType: 'rss',
        summary: 'Summary',
        articleText: 'Full article body about a brand Instagram campaign.',
      },
    ],
    pillar
  );
  assert.match(prompt, /Region: IN/);
  assert.match(prompt, /\[1\] Source: SocialSamosa/);
  assert.match(prompt, /Article Details:/);
  assert.match(prompt, /STRICT SIMPLE ENGLISH RULES/);
  assert.match(prompt, /NAME THE BRAND\/ENTITY IN LINE 1/);
  assert.match(prompt, /Big Brand Instagram Campaign/);
});

test('7-day pillar calendar, channel roster parser, and article text extractor work cleanly', async () => {
  assert.equal(WEEKLY_PILLARS.length, 7);
  // 2026-11-30 is Monday in IST
  assert.equal(getPillarForDate(new Date('2026-11-30T05:00:00Z')).id, 'big-brand-ig-campaign');
  assert.equal(getPillarForDate(new Date('2026-12-01T05:00:00Z')).id, 'unconventional-brand-growth');
  assert.equal(getPillarForDate(new Date('2026-12-02T05:00:00Z')).id, 'trending-reels-formats');
  assert.equal(getPillarForDate(new Date('2026-12-03T05:00:00Z')).id, 'non-business-inspo');
  assert.equal(getPillarForDate(new Date('2026-12-04T05:00:00Z')).id, 'channel-decode');
  assert.equal(getPillarForDate(new Date('2026-12-05T05:00:00Z')).id, 'organic-growth-positioning');
  assert.equal(getPillarForDate(new Date('2026-12-06T05:00:00Z')).id, 'weekly-social-recap');
  assert.equal(getPillarForDate(new Date('2026-11-30T05:00:00Z'), 'channel-decode').id, 'channel-decode');

  const rawChannels = await fs.readFile(DEFAULT_CHANNELS_PATH, 'utf-8');
  const channels = parseChannelsMarkdown(rawChannels);
  assert.ok(channels.length >= 15, `Expected >= 15 starter channels, got ${channels.length}`);
  assert.ok(channels.some((c) => c.handle === '@zomato'));
  assert.ok(channels.some((c) => c.handle === '@duolingo'));

  const html = `<html><body>
    <nav><p>Home About Contact Subscribe to our newsletter now</p></nav>
    <article>
      <p>Short</p>
      <p>Instagram Trial Reels lets creators test new video ideas with non-followers before pushing them to their main grid.</p>
      <p>Brands using this feature can spot winning hooks fast without hurting their regular engagement rate.</p>
      <script>console.log("ignore me")</script>
    </article>
    <footer><p>All rights reserved privacy policy cookie settings</p></footer>
  </body></html>`;
  const extracted = extractReadableArticleText(html);
  assert.match(extracted, /Instagram Trial Reels/);
  assert.match(extracted, /winning hooks fast/);
  assert.ok(!extracted.includes('console.log'));
  assert.ok(!extracted.includes('All rights reserved'));
});

test('publishToLinkedIn verifies Make.com webhook delivery, dry-run safety, error handling, and secret redaction', async () => {
  const prevWebhook = process.env.LINKEDIN_WEBHOOK_URL;
  const receivedBodies: unknown[] = [];
  let nextStatus = 200;
  let nextResponseBody = 'Accepted';

  const mockServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf-8');
      receivedBodies.push(JSON.parse(raw));
      res.writeHead(nextStatus, { 'Content-Type': 'text/plain' });
      res.end(nextResponseBody);
    });
  });

  await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const addr = mockServer.address();
  assert.ok(addr && typeof addr === 'object');
  const mockUrl = `http://127.0.0.1:${addr.port}/secret-hook-token-12345`;

  try {
    process.env.LINKEDIN_WEBHOOK_URL = mockUrl;

    // 1. dryRun=true must NOT call the webhook at all
    const dryRes = await publishToLinkedIn('Dry run post text', { dryRun: true });
    assert.equal(dryRes.status, 'dry-run');
    assert.equal(receivedBodies.length, 0);

    // 2. Live webhook POST sends structured JSON and reports published on 200
    const liveRes = await publishToLinkedIn('Live mock post text', {
      dryRun: false,
      trendTitle: 'Mock Indian Campaign',
      trendUrl: 'https://example.com/campaign',
    });
    assert.equal(liveRes.status, 'published');
    assert.equal(receivedBodies.length, 1);
    const body = receivedBodies[0] as Record<string, string>;
    assert.equal(body.text, 'Live mock post text');
    assert.equal(body.trendTitle, 'Mock Indian Campaign');
    assert.equal(body.trendUrl, 'https://example.com/campaign');
    assert.equal(body.source, 'social-autopilot');

    // 3. HTTP 410 returns actionable Make.com hint and redacts any echoed secret URL
    nextStatus = 410;
    nextResponseBody = `There is no scenario listening for ${mockUrl}`;
    const errRes = await publishToLinkedIn('Should fail cleanly', { dryRun: false });
    assert.equal(errRes.status, 'failed');
    assert.match(errRes.message, /HTTP 410/);
    assert.match(errRes.message, /Scheduling to ON/i);
    assert.ok(!errRes.message.includes('secret-hook-token-12345'), 'Webhook URL must be redacted');

    // 4. Invalid webhook URL fails cleanly without throwing
    process.env.LINKEDIN_WEBHOOK_URL = 'not-a-valid-url';
    const invalidRes = await publishToLinkedIn('Invalid URL test', { dryRun: false });
    assert.equal(invalidRes.status, 'failed');
    assert.match(invalidRes.message, /Invalid LINKEDIN_WEBHOOK_URL/);
  } finally {
    if (prevWebhook === undefined) {
      delete process.env.LINKEDIN_WEBHOOK_URL;
    } else {
      process.env.LINKEDIN_WEBHOOK_URL = prevWebhook;
    }
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
});
