import { runGlobalBenchmarkReview } from '../src/intelligence/benchmarkReviewer';

const report = runGlobalBenchmarkReview();

console.log('=== Guardian Angel Global Benchmark & Anti-Copy-Paste Review ===');
console.log(`Cases Evaluated      : ${report.totalCases}`);
console.log(`Portfolio Assertions : ${report.passedAssertions}/${report.totalAssertions} passed`);
console.log(`Precision / Recall   : ${(report.precision * 100).toFixed(1)}% / ${(report.recall * 100).toFixed(1)}%`);
console.log(
  `Anti-Copy-Paste Gate : ${report.antiCopyPastePassed}/${report.antiCopyPasteTotal} passed (max 4-gram overlap ${(report.maxObservedCopyPasteRatio * 100).toFixed(1)}%)`
);
console.log(`Empirical Outcomes   : ${report.learningEntries.length} benchmark outcomes tracked`);

if (report.failedAssertions.length > 0) {
  console.error('\nFailed Assertions:');
  for (const f of report.failedAssertions) {
    console.error(`- [${f.accessionCode}] (${f.userId}): ${f.reason}`);
  }
  process.exitCode = 1;
} else {
  console.log('\nAll global macro, micro, and adversarial trap benchmarks passed.');
}
