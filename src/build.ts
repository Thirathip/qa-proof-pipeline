import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { classify, type Evidence } from './classify.ts';
import { loadAiNotes, loadDesign } from './design.ts';
import { homePage, proofPage, type Result, reviewPage } from './html.ts';

const design = loadDesign();
const notes = loadAiNotes();

const results: Result[] = design.cases.map((testCase) => {
  const file = `evidence/${testCase.ref}.json`;
  const evidence = existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as Evidence)
    : undefined;
  return { testCase, evidence, verdict: classify(testCase, evidence, notes) };
});

rmSync('site', { recursive: true, force: true });
mkdirSync('site');
cpSync('site-src', 'site', { recursive: true });
if (existsSync('evidence')) cpSync('evidence', 'site/evidence', { recursive: true });
writeFileSync('site/index.html', homePage());
writeFileSync('site/review.html', reviewPage(design));
writeFileSync('site/proof.html', proofPage(design, results, notes));

for (const { testCase, verdict } of results)
  console.log(
    `${testCase.ref}  ${verdict.status.padEnd(7)} ${verdict.reasons.map(({ en }) => en).join(' ')}`,
  );

// A known bug is expected to fail. Anything else that fails, or a bug that no longer does, needs a look.
const surprises = results.filter(
  ({ testCase, verdict }) =>
    verdict.status === 'rerun' || (verdict.status === 'failed') !== Boolean(testCase.knownBug),
);
if (surprises.length) {
  console.error(`Unexpected: ${surprises.map(({ testCase }) => testCase.ref).join(', ')}`);
  process.exitCode = 1;
}
