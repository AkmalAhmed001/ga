import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDirectWireEvent,
  classifyFeedItem,
  FeedProviderSpec,
  isRelevantIntelligenceItem,
  parseRssOrAtomXml,
  sanitizeFeedText,
  sanitizeHttpUrl,
} from './rssParser';
import { calculateCorroborationScore, validateReportCompliance } from './engine';
import { IntelligenceDomain } from './types';

const SAMPLE_FED_SPEC: FeedProviderSpec = {
  id: 'fed-rss',
  name: 'Federal Reserve Board',
  url: 'https://www.federalreserve.gov/feeds/press_all.xml',
  category: 'Official RSS',
  authorityTier: 'Primary Official',
  defaultDomain: IntelligenceDomain.GLOBAL_ECONOMICS,
  regionHint: 'United States · Global USD',
};

const SAMPLE_WIRE_SPEC: FeedProviderSpec = {
  id: 'aljazeera-wire',
  name: 'Al Jazeera International',
  url: 'https://www.aljazeera.com/xml/rss/all.xml',
  category: 'Global Wire',
  authorityTier: 'Institutional Wire',
  defaultDomain: IntelligenceDomain.GEOPOLITICS,
  regionHint: 'Middle East & Energy Corridors',
};

test('sanitizeFeedText strips HTML tags, script tags, and decodes entities safely', () => {
  const dirty =
    '<p>Federal Reserve &amp; ECB issue <strong>joint liquidity</strong> notice.<script>alert(1)</script></p>';
  const clean = sanitizeFeedText(dirty);
  assert.equal(clean, 'Federal Reserve & ECB issue joint liquidity notice.');
  assert.ok(!clean.includes('<script>'));
  assert.ok(!clean.includes('alert(1)'));
});

test('sanitizeHttpUrl allows https/http links and rejects javascript/data/file URLs', () => {
  assert.equal(
    sanitizeHttpUrl('https://www.federalreserve.gov/newsevents/pressreleases/monetary2026.htm'),
    'https://www.federalreserve.gov/newsevents/pressreleases/monetary2026.htm'
  );
  assert.equal(sanitizeHttpUrl('javascript:alert(document.cookie)'), undefined);
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>'), undefined);
  assert.equal(sanitizeHttpUrl('file:///etc/passwd'), undefined);
});

test('parseRssOrAtomXml parses RSS 2.0 and Atom entries with deduplication', () => {
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel>
      <item>
        <title><![CDATA[Federal Reserve announces updated liquidity facility terms]]></title>
        <link>https://www.federalreserve.gov/press/1</link>
        <description>&lt;p&gt;Standing repo parameters adjusted for primary dealers.&lt;/p&gt;</description>
        <pubDate>Fri, 05 Dec 2026 14:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Federal Reserve announces updated liquidity facility terms</title>
        <link>javascript:evil()</link>
        <description>Duplicate title should be skipped</description>
      </item>
      <item>
        <title>Bank capital surcharge technical review published</title>
        <link>javascript:alert(1)</link>
        <description>Annual capital surcharge review details.</description>
        <pubDate>Fri, 05 Dec 2026 12:30:00 GMT</pubDate>
      </item>
    </channel></rss>`;

  const items = parseRssOrAtomXml(rss, 5);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'Federal Reserve announces updated liquidity facility terms');
  assert.equal(items[0].link, 'https://www.federalreserve.gov/press/1');
  assert.equal(items[0].summary, 'Standing repo parameters adjusted for primary dealers.');
  // Unsafe javascript: link on second item must be dropped
  assert.equal(items[1].link, undefined);
});

test('isRelevantIntelligenceItem filters sports/entertainment noise while retaining financial and geopolitical items', () => {
  assert.equal(
    isRelevantIntelligenceItem(
      'Israel Adesanya returns to headline UFC Fight Night event',
      'Former champion books main card bout.',
      SAMPLE_WIRE_SPEC
    ),
    false
  );
  assert.equal(
    isRelevantIntelligenceItem(
      'Canada women beat Jamaica in CONCACAF Championship semifinal',
      'Goalkeeper saves two penalties.',
      SAMPLE_WIRE_SPEC
    ),
    false
  );
  assert.equal(
    isRelevantIntelligenceItem(
      'Crowds gather on Bondi Beach to mark anniversary of mass shooting',
      'Memorial service draws residents along Sydney coast.',
      SAMPLE_WIRE_SPEC
    ),
    false
  );
  const westBankClass = classifyFeedItem(
    'Diplomatic ministers review West Bank border security protocols',
    'Regional envoy holds talks on security corridor.',
    SAMPLE_WIRE_SPEC
  );
  assert.equal(westBankClass.domain, IntelligenceDomain.GEOPOLITICS);
  assert.equal(
    isRelevantIntelligenceItem(
      'Gulf maritime authorities issue shipping advisory near Strait of Hormuz',
      'Energy corridor insurers review transit risk premiums.',
      SAMPLE_WIRE_SPEC
    ),
    true
  );
  assert.equal(
    isRelevantIntelligenceItem(
      'Minutes of the Board of Governors administrative meeting',
      'Routine institutional publication.',
      SAMPLE_FED_SPEC
    ),
    true
  );
});

test('classifyFeedItem scores official high-impact releases accurately', () => {
  const res = classifyFeedItem(
    'Federal Reserve monetary policy rate decision addresses inflation and liquidity',
    'Central bank releases updated sovereign treasury runoff guidance.',
    SAMPLE_FED_SPEC
  );
  assert.equal(res.domain, IntelligenceDomain.GLOBAL_ECONOMICS);
  assert.ok(res.globalSignificance >= 85);
  assert.ok(res.keywords.includes('monetary policy'));
});

test('buildDirectWireEvent creates a fully compliant 7-section Guardian Angel record', () => {
  const event = buildDirectWireEvent(
    {
      title: 'Federal Reserve releases semi-annual Financial Stability Report on Treasury liquidity',
      summary: 'Review examines leverage across non-bank financial intermediaries and funding markets.',
      link: 'https://www.federalreserve.gov/publications/financial-stability.htm',
      publishedAt: '2026-12-06T09:00:00Z',
    },
    SAMPLE_FED_SPEC,
    0
  );

  assert.equal(event.processingTier, 'Direct Verified Wire');
  assert.deepEqual(event.sourceProviderIds, ['fed-rss']);
  const compliance = validateReportCompliance(event.sections);
  assert.equal(compliance.valid, true);
  assert.equal(compliance.missingSections.length, 0);
  assert.equal(compliance.advisoryViolations.length, 0);
});

test('calculateCorroborationScore weights Primary Official and multi-tier sources higher', () => {
  const multiTier = calculateCorroborationScore(
    [
      {
        title: 'BoJ Policy Statement',
        publisher: 'Bank of Japan',
        tier: 'Primary Official',
        publishedAt: '2026-12-06T01:00:00Z',
      },
      {
        title: 'BIS Basis Monitor',
        publisher: 'BIS',
        tier: 'Policy Research',
        publishedAt: '2026-12-06T02:00:00Z',
      },
      {
        title: 'FT Markets Wire',
        publisher: 'Financial Times',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-06T02:30:00Z',
      },
    ],
    10
  );

  const singleWire = calculateCorroborationScore(
    [
      {
        title: 'Single Wire Brief',
        publisher: 'Global Wire',
        tier: 'Institutional Wire',
        publishedAt: '2026-12-06T01:00:00Z',
      },
    ],
    1
  );

  assert.equal(multiTier.hasPrimaryOfficial, true);
  assert.equal(multiTier.distinctPublishers, 3);
  assert.equal(multiTier.originalDisclosures, 1);
  assert.equal(multiTier.independentConfirmations, 1);
  assert.equal(multiTier.sameDisclosureReporting, 1);
  assert.ok(multiTier.score >= 75 && multiTier.score < 100);
  assert.ok(singleWire.score < 40);
});

test('Direct Verified Wire fallback produces compliant non-advisory dossiers without Gemini', () => {
  const wireEvent = buildDirectWireEvent(
    {
      title: 'OGRA revises high-speed diesel pricing across Pakistan freight corridors',
      summary: 'Strong buy signals and you should buy oil futures are stripped cleanly.',
      link: 'https://www.brecorder.com/news/fallback-test',
      publishedAt: '2026-12-06T12:00:00Z',
    },
    SAMPLE_WIRE_SPEC,
    1
  );

  assert.equal(wireEvent.processingTier, 'Direct Verified Wire');
  const check = validateReportCompliance(wireEvent.sections);
  assert.equal(check.valid, true);
  assert.equal(check.advisoryViolations.length, 0);
  assert.ok(wireEvent.sections.uncertainty.includes('Boundary notice:'));
});

