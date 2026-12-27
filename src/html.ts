import type { Evidence, Verdict } from './classify.ts';
import type { AiNote, Design, TestCase } from './design.ts';

const esc = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface Result {
  testCase: TestCase;
  evidence?: Evidence;
  verdict: Verdict;
}

const LABEL = {
  ready: 'Ready to approve',
  review: 'Needs a person',
  failed: 'Failed',
  rerun: 'Run again',
} as const;

const layout = (title: string, current: string, body: string, script = '') => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
<nav aria-label="Pages">
${[
  ['index.html', 'How it works'],
  ['review.html', 'Draft review'],
  ['proof.html', 'Proof'],
]
  .map(
    ([href, label]) =>
      `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${label}</a>`,
  )
  .join('\n')}
<a class="out" href="https://thirathip.github.io/">Portfolio</a>
</nav>
<main>
${body}
</main>
<footer>Demo on <a href="https://www.saucedemo.com">Sauce Demo</a>, a public practice shop. What you choose here stays in your browser.</footer>
${script && `<script type="module" src="${script}"></script>`}
</body>
</html>
`;

const toolbar = (extra = '') => `<div class="toolbar">
<p id="progress" role="status"></p>
<div>${extra}<button type="button" id="copy">Copy result</button><button type="button" id="reset">Start over</button></div>
</div>`;

const caseHead = ({ ref, title, technique, priority, requirements }: TestCase) =>
  `<h2><span class="ref">${ref}</span> ${esc(title)}</h2>
<p class="meta">${esc(technique)} · ${priority} priority · ${requirements.join(', ')}</p>`;

export function reviewPage(design: Design): string {
  const covered = (id: string) =>
    design.cases.filter(({ requirements }) => requirements.includes(id)).map(({ ref }) => ref);
  return layout(
    `${design.feature}: draft review`,
    'review.html',
    `<header>
<h1>Draft review: ${design.feature}</h1>
<p>Test cases are agreed here before any automation is written. Agree with a case, or disagree and say what to change.</p>
</header>
<section class="plain">
<h2>What the cases cover</h2>
<div class="scroll"><table>
<thead><tr><th scope="col">Requirement</th><th scope="col">Cases</th></tr></thead>
<tbody>${design.requirements
      .map(
        ({ id, text }) =>
          `<tr><td><b>${id}</b> ${esc(text)}</td><td>${
            covered(id)
              .map((ref) => `<a href="#${ref}">${ref}</a>`)
              .join(' ') || 'None'
          }</td></tr>`,
      )
      .join('')}</tbody>
</table></div>
<h2>Waiting for an answer</h2>
${design.questions
  .map(({ id, requirement, text }) => `<p><b>${id}</b> (${requirement}) ${esc(text)}</p>`)
  .join('')}
</section>
${toolbar()}
${design.cases
  .map(
    (testCase) => `<article id="${testCase.ref}" data-ref="${testCase.ref}">
${caseHead(testCase)}
<p><b>Before you start:</b> ${esc(testCase.precondition)}</p>
<ol class="steps">${testCase.steps
      .map(
        ({ action, expected }) =>
          `<li>${esc(action)}<ul>${expected
            .map(({ id, text }) => `<li><span class="ref">${id}</span> ${esc(text)}</li>`)
            .join('')}</ul></li>`,
      )
      .join('')}</ol>
<div class="decide">
<button type="button" data-choice="Agree" aria-pressed="false">Agree</button>
<button type="button" data-choice="Disagree" aria-pressed="false">Disagree</button>
<label>Remark<input type="text" data-remark placeholder="What should change?"></label>
</div>
</article>`,
  )
  .join('\n')}`,
    'review.js',
  );
}

function expectedRow(
  { id, text }: { id: string; text: string },
  evidence: Evidence | undefined,
  notes: AiNote[],
): string {
  const check = evidence?.checks.find((item) => item.id === id);
  const state = !check ? 'none' : check.ok ? 'pass' : 'fail';
  const label = { none: 'No check', pass: 'Passed', fail: 'Failed' }[state];
  const difference =
    state === 'fail' && check?.received
      ? `<div class="diff"><div class="good"><span>Expected</span><span>${esc(check.expected ?? '')}</span></div><div class="bad"><span>Received</span><span>${esc(check.received)}</span></div></div>`
      : '';
  const ai = notes
    .filter((note) => note.expected === id)
    .map(({ note }) => `<p class="ai"><b>AI note</b> ${esc(note)}</p>`)
    .join('');
  return `<li><span class="mark ${state}">${label}</span><span class="ref">${id}</span> ${esc(text)}${difference}${ai}</li>`;
}

export function proofPage(design: Design, results: Result[], notes: AiNote[]): string {
  const count = (status: Verdict['status']) =>
    results.filter(({ verdict }) => verdict.status === status).length;
  const finished = results
    .map(({ evidence }) => evidence?.finishedAt ?? '')
    .sort()
    .at(-1);
  return layout(
    `${design.feature}: proof`,
    'proof.html',
    `<header>
<h1>Proof: ${design.feature}</h1>
<p>Each expected result sits next to the check and the screenshot that prove it. Playwright reports what happened. A person decides whether the case passes.</p>
<p class="meta">${finished ? `Run finished <time datetime="${finished}">${finished.slice(0, 16).replace('T', ' ')} UTC</time>` : 'Not run yet'}</p>
</header>
${toolbar(count('ready') ? `<button type="button" id="approve-ready">Pass all ${count('ready')} ready cases</button>` : '')}
<div class="filters" role="group" aria-label="Show">
<button type="button" data-filter="all" aria-pressed="true">All ${results.length}</button>
${(['failed', 'review', 'rerun', 'ready'] as const)
  .filter(count)
  .map(
    (status) =>
      `<button type="button" data-filter="${status}" aria-pressed="false">${LABEL[status]} ${count(status)}</button>`,
  )
  .join('')}
</div>
${results
  .map(({ testCase, evidence, verdict }) => {
    const own = notes.filter(({ ref }) => ref === testCase.ref);
    // The AI note is printed beside the expected item it is about.
    const reasons = verdict.reasons.filter((reason) => !reason.startsWith('AI note'));
    return `<article id="${testCase.ref}" data-ref="${testCase.ref}" data-status="${verdict.status}">
<span class="status ${verdict.status}">${LABEL[verdict.status]}</span>
${caseHead(testCase)}
${reasons.map((reason) => `<p>${esc(reason)}</p>`).join('')}
<p><b>Before you start:</b> ${esc(testCase.precondition)}</p>
${testCase.steps
  .map((step, index) => {
    const shot = evidence?.steps.find(({ number }) => number === index + 1)?.screenshot;
    return `<div class="proof-step"><div>
<h3>Step ${index + 1}</h3>
<p>${esc(step.action)}</p>
<ul class="checks">${step.expected.map((item) => expectedRow(item, evidence, own)).join('')}</ul>
</div>${
      shot
        ? `<a class="shot" href="evidence/${shot}"><img src="evidence/${shot}" loading="lazy" alt="Page after step ${index + 1} of ${testCase.ref}"></a>`
        : '<p class="shot">No screenshot</p>'
    }</div>`;
  })
  .join('')}
<div class="decide">
${
  verdict.status === 'rerun'
    ? '<p>There is no valid evidence to decide on.</p>'
    : `<button type="button" data-choice="Pass" aria-pressed="false">Pass</button>
<button type="button" data-choice="Fail" aria-pressed="false">Fail</button>
<label data-why hidden>Why?<select data-reason><option value="">Choose a reason</option><option>The app is wrong</option><option>The expected result is wrong</option><option>The test or its data is wrong</option></select></label>
${testCase.knownBug ? `<a href="https://github.com/Thirathip/playwright-e2e-demo/blob/main/docs/BUGS.md">Bug report ${testCase.knownBug}</a>` : ''}`
}
</div>
</article>`;
  })
  .join('\n')}`,
    'proof.js',
  );
}

export const homePage = () =>
  layout(
    'QA proof pipeline',
    'index.html',
    `<header>
<h1>A green test is not proof by itself.</h1>
<p>A test can pass while checking the wrong thing, and that gets easier to miss when AI helps write it. This small pipeline ties every expected result to its own check and screenshot, then asks a person to decide.</p>
<p class="links"><a href="proof.html">Open the proof page</a><a href="review.html">Open the draft review</a><a href="https://github.com/Thirathip/qa-proof-pipeline">Code</a></p>
</header>
<section class="plain">
<h2>From requirement to decision</h2>
<ol class="flow">
<li><b>Write the cases</b> Each expected result gets an id. Anything the requirement leaves open becomes a question, not a guess.</li>
<li><b>Agree on them</b> The team reviews the draft before automation starts.</li>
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
</section>`,
  );
