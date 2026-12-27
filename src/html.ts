import type { Evidence, Verdict } from './classify.ts';
import type { AiNote, Design, TestCase } from './design.ts';

export interface Result {
  testCase: TestCase;
  evidence?: Evidence;
  verdict: Verdict;
}

const page = (title: string, style: string, body: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="${style}.css">
</head>
<body>
${body}
</body>
</html>
`;

/** The two working pages draw themselves from the data they carry. */
const appPage = (title: string, name: string, data: unknown) =>
  page(
    title,
    name,
    `<div id="app"></div>
<noscript>This page needs JavaScript.</noscript>
<script type="application/json" id="data">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>
<script type="module" src="${name}.js"></script>`,
  );

export const reviewPage = (design: Design) =>
  appPage(`${design.feature}: test case review`, 'review', design);

export const proofPage = (design: Design, results: Result[], notes: AiNote[]) =>
  appPage(`${design.feature}: proof`, 'proof', { feature: design.feature, results, notes });

export const homePage = () =>
  page(
    'QA proof pipeline',
    'style',
    `<nav aria-label="Pages">
<a href="index.html" aria-current="page">How it works</a>
<a href="review.html">Test case review</a>
<a href="proof.html">Proof</a>
<a href="https://thirathip.github.io/">Portfolio</a>
</nav>
<main>
<header>
<h1>A green test is not proof by itself.</h1>
<p>A test can pass while checking the wrong thing, and that gets easier to miss when AI helps write it. This small pipeline ties every expected result to its own check and screenshot, then asks a person to decide.</p>
<p class="links"><a href="proof.html">Open the proof page</a><a href="review.html">Open the test case review</a><a href="https://github.com/Thirathip/qa-proof-pipeline">Code</a></p>
</header>
<section class="plain">
<h2>From requirement to decision</h2>
<ol class="flow">
<li><b>Write the cases</b> Each expected result gets an id. Anything the requirement leaves open becomes a question, not a guess.</li>
<li><b>Agree on them</b> The team reviews the cases before automation starts.</li>
<li><b>Run and record</b> Playwright saves a check for each expected id and a screenshot for each step.</li>
<li><b>Sort the results</b> Rules decide how much attention a case needs. They never decide that it passed.</li>
<li><b>Decide</b> A person passes or fails each case, and says why it failed.</li>
</ol>
<h2>How results are sorted</h2>
<dl>
<dt><span class="status failed">Failed</span></dt><dd>A check for an expected result did not hold.</dd>
<dt><span class="status review">Needs a person</span></dt><dd>An expected result has no check, the test passed only on a retry, or an AI note questions a check.</dd>
<dt><span class="status rerun">Run again</span></dt><dd>No evidence, the case was edited after the run, or the test broke before it finished.</dd>
<dt><span class="status ready">Ready to approve</span></dt><dd>Every expected result has a check that passed, and nothing is in doubt.</dd>
</dl>
<h2>Two cases to look at</h2>
<p><a href="proof.html#CHK-04">CHK-04</a> fails on a real rounding bug in the shop.</p>
<p><a href="proof.html#CHK-05">CHK-05</a> passes, but its tax check is too weak. The weak check was left in on purpose to show how it is caught.</p>
</section>
</main>
<footer>Demo on <a href="https://www.saucedemo.com">Sauce Demo</a>, a public practice shop. What you choose here stays in your browser.</footer>`,
  );
