import assert from 'node:assert/strict';
import test from 'node:test';
import { scorePersonalRelevance } from './engine.ts';
import { SEED_CENTRAL_POOL } from './seedData.ts';
import { IntelligenceDomain, type CentralPoolEvent, type UserPriority } from './types.ts';

function stakes(first: Partial<UserPriority>): UserPriority[] {
  return [
    {
      slot: 1,
      domain: IntelligenceDomain.FINANCIAL_MARKETS,
      focusTitle: 'My holdings',
      keywords: ['zzqqnomatch'],
      exposureContext: '',
      ...first,
    },
    { slot: 2, domain: IntelligenceDomain.FINANCIAL_MARKETS, focusTitle: 'b', keywords: ['zzqqb'], exposureContext: '' },
    { slot: 3, domain: IntelligenceDomain.FINANCIAL_MARKETS, focusTitle: 'c', keywords: ['zzqqc'], exposureContext: '' },
  ];
}

function eventMentioning(text: string): CentralPoolEvent {
  const base = SEED_CENTRAL_POOL.find((e) => /export rules/i.test(e.headline))!;
  return {
    ...base,
    headline: `${text} shares fall as new semiconductor export licensing rules take effect`,
    sections: { ...base.sections, event: `${text} faces new semiconductor export licensing rules.` },
  };
}

test('tickers listed on a stake select events for that stake even with no matching keywords', () => {
  const ev = eventMentioning('TSMC supplier ASML');
  const withTickers = scorePersonalRelevance(ev, stakes({ exposureSpec: { tickers: ['ASML', 'TSM'] } }));
  assert.ok(withTickers.score > 0, 'ticker ASML must make the event relevant');
  assert.deepEqual(withTickers.matchedKeywords, ['asml']);
  // A ticker behaves exactly like the same name typed as a keyword.
  const asKeyword = scorePersonalRelevance(ev, stakes({ keywords: ['asml'] }));
  assert.equal(withTickers.score, asKeyword.score);
  assert.equal(withTickers.matchingMode, asKeyword.matchingMode);
  const without = scorePersonalRelevance(ev, stakes({}));
  assert.equal(without.score, 0, 'baseline: no keywords and no tickers means no match');
});

test('very short tickers do not match ordinary words', () => {
  const ev = eventMentioning('Regional bank');
  const r = scorePersonalRelevance(ev, stakes({ exposureSpec: { tickers: ['GE', 'MU'] } }));
  assert.equal(r.score, 0);
});
