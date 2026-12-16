import { ALL_FEEDS } from '../src/config/feeds';
import { parseRssOrAtomXml } from '../src/intelligence/rssParser';

const TIMEOUT_MS = 8000;
const USER_AGENT = 'GuardianAngelIntelligence/2.0 (+institutional-aggregator)';

async function checkFeed(feed: (typeof ALL_FEEDS)[number]) {
  const start = Date.now();
  if (!feed.url.startsWith('https://')) {
    return { id: feed.id, name: feed.name, ok: false, status: 'NON_HTTPS', items: 0, ms: 0, url: feed.url };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(feed.url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, */*' },
      signal: controller.signal,
    });
    const text = await res.text();
    const ms = Date.now() - start;
    if (!res.ok) {
      return { id: feed.id, name: feed.name, ok: false, status: `HTTP_${res.status}`, items: 0, ms, url: feed.url };
    }
    if (feed.format === 'json') {
      JSON.parse(text);
      return { id: feed.id, name: feed.name, ok: true, status: 'JSON_OK', items: 1, ms, url: feed.url };
    }
    const parsed = parseRssOrAtomXml(text);
    const ok = parsed.length > 0;
    return {
      id: feed.id,
      name: feed.name,
      ok,
      status: ok ? 'RSS_OK' : 'ZERO_ITEMS',
      items: parsed.length,
      ms,
      url: feed.url,
    };
  } catch (err: any) {
    return {
      id: feed.id,
      name: feed.name,
      ok: false,
      status: err?.name === 'AbortError' ? 'TIMEOUT' : (err?.code || err?.message || 'FETCH_ERR').slice(0, 40),
      items: 0,
      ms: Date.now() - start,
      url: feed.url,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const seen = new Set<string>();
  const uniqueFeeds = ALL_FEEDS.filter((f) => {
    if (seen.has(f.id)) return false;
    seen.add(f.id);
    return true;
  });

  const results = await Promise.all(uniqueFeeds.map(checkFeed));
  const ok = results.filter((r) => r.ok);
  const bad = results.filter((r) => !r.ok);

  console.log(`\n=== LIVE FEED CHECK (${ok.length}/${results.length} PASS) ===\n`);
  console.log('LIVE FEEDS:');
  for (const r of ok) {
    console.log(`  ✓ ${r.id.padEnd(24)} ${r.status.padEnd(8)} items=${String(r.items).padEnd(4)} ${r.ms}ms  ${r.name}`);
  }
  console.log('\nFAILED / DEAD / PAYWALLED FEEDS:');
  for (const r of bad) {
    console.log(`  ✗ ${r.id.padEnd(24)} ${String(r.status).padEnd(18)} ${r.ms}ms  ${r.name} (${r.url})`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
