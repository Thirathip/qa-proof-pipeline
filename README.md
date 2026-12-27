# qa-proof-pipeline

A green test can still check the wrong thing. This small pipeline ties every expected result of a
test case to its own check and screenshot, sorts the results by how much attention they need, and
leaves the decision to a person.

**[Proof page](https://thirathip.github.io/qa-proof-pipeline/proof.html)** ·
**[Test case review](https://thirathip.github.io/qa-proof-pipeline/review.html)** ·
**[How it works](https://thirathip.github.io/qa-proof-pipeline/)**

```mermaid
flowchart LR
  A[Test cases] --> B[Test case review]
  B --> C[Playwright run]
  C --> D[Evidence per expected id]
  D --> E[Sorting rules]
  N[AI notes] --> E
  E --> F[Proof page]
  F --> G[A person decides]
```

## How a test records proof

```ts
test('CHK-03 item total of Backpack and Bike Light', async ({ page, proof }) => {
  await openCheckout(page, BACKPACK, BIKE_LIGHT);

  await proof.step(1, () => submitBuyer(page), {
    '1.1': () => expect(page.getByTestId('subtotal-label')).toHaveText('Item total: $39.98'),
  });
});
```

`1.1` is the id of the expected result in [`design/checkout.json`](design/checkout.json). An unknown
id is an error. An id with no check sends the case to a person.

## Sorting rules

| Result           | When                                                                        |
| ---------------- | --------------------------------------------------------------------------- |
| Failed           | A check for an expected result did not hold                                 |
| Needs a person   | A missing check, a pass only on retry, or an AI note that questions a check |
| Run again        | No evidence, the case was edited after the run, or the test broke midway    |
| Ready to approve | Every expected result has a check that passed, and nothing is in doubt      |

The rules are in [`src/classify.ts`](src/classify.ts), with unit tests beside it.

## Design decisions

- **A broken setup is not an app failure.** Only a failed check counts as Failed. A timeout while
  preparing the cart means the case has to run again.
- **Evidence belongs to one version of the case.** Each run stores a fingerprint of the case. Edit
  the case and its old evidence no longer counts.
- **The screenshot is taken after the checks.** Taken right after the click, it showed a page that
  had not finished loading, so the picture proved nothing.
- **AI can raise a doubt but cannot approve.** A note only moves a case towards a person.

## Run it

```bash
npm ci
npx playwright install chromium
npm run evidence   # CHK-04 fails here: it is a known bug in the shop
npm run build      # writes site/
npx serve site
```

## Limits of the demo

- The shop publishes no requirements, so the ones here were written for this demo.
- The AI note is a file written with Claude Code and committed. The pipeline does not call a model.
- CHK-05 has a weak check on purpose, to show how it is caught.
- The pages are in Thai with an English switch. CSV export, search and the matrix work; nothing connects to Jira or Zephyr.
- Decisions stay in the visitor's browser. A team would need shared storage.

Built with Claude Code as a pair programmer.
