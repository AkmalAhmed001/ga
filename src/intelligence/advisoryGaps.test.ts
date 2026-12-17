import assert from 'node:assert/strict';
import test from 'node:test';
import { detectAdvisoryViolations, scrubAdvisoryText } from './advisoryFilter';

const ADVICE = [
  'You should probably buy Nvidia before earnings.',
  'Investors should definitely sell their gold.',
  'Investors should start buying gold.',
  'We advise selling Brent futures.',
  'Now is the time to sell your Bitcoin.',
  'Time to dump tech stocks.',
  "It's time to hedge oil exposure.",
  "I'd get out of bonds here.",
  "We're buying gold at these levels.",
  'Gold looks like a must-own right now.',
  'Consider reducing duration.',
  'Traders should be long crude.',
  'Buy Nvidia.',
  'Load up on Treasuries.',
  'Dump your Bitcoin.',
  'You should vote against this candidate.',
];

const FACTUAL = [
  'Regulators consider short selling ban on banks.',
  'The Senate will vote against the tariff bill on Friday.',
  'Hedge funds trim tech positions as yields rise.',
  'CFTC data show speculators short the nasdaq futures.',
  'Central banks accumulate gold.',
  'Long COVID cases rise.',
  'Fund managers must allocate to bonds under new pension rules.',
  'Parliament voted against the budget amendment.',
  'Buy now pay later firm Klarna reports quarterly loss.',
  'The must-have features of the new phone were announced.',
  'Analysts said investors are buying gold as yields fall.',
  'Traders were long crude ahead of the OPEC meeting.',
];

test('advisory filter catches adverb-padded, timing, duration and first-person advice', () => {
  for (const s of ADVICE) {
    assert.ok(detectAdvisoryViolations(s).length > 0, `missed advice: "${s}"`);
    assert.equal(scrubAdvisoryText(s), '', `scrub kept advice: "${s}"`);
  }
});

test('advisory filter leaves third-person factual reporting untouched', () => {
  for (const s of FACTUAL) {
    assert.deepEqual(detectAdvisoryViolations(s), [], `false positive: "${s}"`);
    assert.equal(scrubAdvisoryText(s), s);
  }
});
