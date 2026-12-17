import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runGlobalBenchmarkReview } from './benchmarkReviewer';
import { GLOBAL_BENCHMARK_CORPUS } from './globalBenchmarkCorpus';
import { GuardianAngelDatabase } from '../server/db';

test('Global macro & micro benchmark corpus passes routing, anti-copy-paste, and SQLite empirical learning', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-bench-'));
  const dbPath = path.join(tmpDir, 'bench.db');
  const db = new GuardianAngelDatabase(dbPath);

  try {
    const report = runGlobalBenchmarkReview({ db });

    assert.equal(report.totalCases, GLOBAL_BENCHMARK_CORPUS.length);
    assert.deepEqual(
      report.failedAssertions,
      [],
      `Expected 0 benchmark failures, got: ${JSON.stringify(report.failedAssertions, null, 2)}`
    );
    assert.equal(report.passedAssertions, report.totalAssertions);
    assert.equal(report.precision, 1);
    assert.equal(report.recall, 1);
    assert.equal(report.antiCopyPastePassed, report.antiCopyPasteTotal);
    assert.ok(
      report.maxObservedCopyPasteRatio <= 0.3,
      `Expected max 4-gram overlap <= 0.30, got ${report.maxObservedCopyPasteRatio}`
    );

    assert.ok(
      report.recordedReviewIds.length >= report.totalAssertions,
      'Expected empirical benchmark reviews persisted in SQLite'
    );
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
