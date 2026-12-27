import { mkdirSync, writeFileSync } from 'node:fs';
import { test as base, type Page } from '@playwright/test';
import type { Evidence } from './classify.ts';
import { fingerprint, loadDesign, type TestCase } from './design.ts';

const OUT = 'evidence';
const plain = (text: string) => text.replace(/\u001b\[[0-9;]*m/g, '');

/** Records what a test did and proved, using the step numbers and expected ids of its case. */
export class Proof {
  readonly steps: Evidence['steps'] = [];
  readonly checks: Evidence['checks'] = [];
  private readonly page: Page;
  readonly testCase: TestCase;

  constructor(page: Page, testCase: TestCase) {
    this.page = page;
    this.testCase = testCase;
  }

  /**
   * Does one step, checks its expected items, then takes the screenshot. The order matters:
   * a picture taken straight after the click can show a page that has not finished loading.
   */
  async step(
    number: number,
    action: () => Promise<void>,
    checks: Record<string, () => Promise<void>>,
  ) {
    const step = this.testCase.steps[number - 1];
    if (!step) throw new Error(`${this.testCase.ref} has no step ${number}`);
    for (const id of Object.keys(checks))
      if (!step.expected.some((item) => item.id === id))
        throw new Error(`${this.testCase.ref} step ${number} has no expected item ${id}`);

    await base.step(`Step ${number}`, action);
    for (const [id, assertion] of Object.entries(checks)) await this.check(id, assertion);

    const screenshot = `${this.testCase.ref}-${number}.jpg`;
    await this.page.screenshot({
      path: `${OUT}/${screenshot}`,
      type: 'jpeg',
      quality: 80,
      fullPage: true,
    });
    this.steps.push({ number, screenshot });
  }

  /** Checks one expected item. A failure is recorded and the case continues, so the rest is still proved. */
  private async check(id: string, assertion: () => Promise<void>) {
    try {
      await base.step(`Expected ${id}`, assertion);
      this.checks.push({ id, ok: true });
    } catch (error) {
      const message = plain(String(error));
      const line = (label: string) =>
        new RegExp(`^\\s*${label}.*?:\\s*(.+)$`, 'm').exec(message)?.[1];
      this.checks.push({ id, ok: false, expected: line('Expected'), received: line('Received') });
    }
  }
}

const design = loadDesign();

/** Test titles start with the case ref: `test('CHK-01 …', …)`. */
export const test = base.extend<{ proof: Proof }>({
  proof: async ({ page, browserName }, use, testInfo) => {
    const ref = testInfo.title.split(' ')[0];
    const testCase = design.cases.find((item) => item.ref === ref);
    if (!testCase) throw new Error(`No case "${ref}" in the design`);
    mkdirSync(OUT, { recursive: true });

    const proof = new Proof(page, testCase);
    await use(proof);

    const evidence: Evidence = {
      ref: testCase.ref,
      fingerprint: fingerprint(testCase),
      browser: browserName,
      finishedAt: new Date().toISOString(),
      retry: testInfo.retry,
      brokenBy: testInfo.error?.message && plain(testInfo.error.message).split('\n')[0],
      steps: proof.steps,
      checks: proof.checks,
    };
    writeFileSync(`${OUT}/${testCase.ref}.json`, JSON.stringify(evidence, null, 2));

    const failed = proof.checks.filter(({ ok }) => !ok).map(({ id }) => id);
    if (failed.length) throw new Error(`${testCase.ref}: expected ${failed.join(', ')} not met`);
  },
});

export { expect } from '@playwright/test';
