import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classify, type Evidence } from './classify.ts';
import { fingerprint, type TestCase, type Text } from './design.ts';

const text = (en: string): Text => ({ th: en, en });

const testCase: TestCase = {
  ref: 'X-1',
  module: 'm',
  title: text('Sample'),
  requirements: ['R1'],
  technique: 'Use case',
  priority: 'High',
  precondition: text('Signed in'),
  steps: [
    {
      action: text('Do it'),
      data: '-',
      expected: [
        { id: '1.1', text: text('A') },
        { id: '1.2', text: text('B') },
      ],
    },
  ],
};
const evidence = (changes: Partial<Evidence> = {}): Evidence => ({
  ref: 'X-1',
  fingerprint: fingerprint(testCase),
  browser: 'chromium',
  finishedAt: '2026-01-01T00:00:00Z',
  retry: 0,
  steps: [{ number: 1, screenshot: 'x.jpg' }],
  checks: [
    { id: '1.1', ok: true },
    { id: '1.2', ok: true },
  ],
  ...changes,
});
const status = (e?: Evidence, notes = [] as Parameters<typeof classify>[2]) =>
  classify(testCase, e, notes).status;

test('every expected item proved: ready', () => assert.equal(status(evidence()), 'ready'));
test('no evidence: rerun', () => assert.equal(status(undefined), 'rerun'));
test('case edited after the run: rerun, even if a check failed', () =>
  assert.equal(
    status(evidence({ fingerprint: 'old', checks: [{ id: '1.1', ok: false }] })),
    'rerun',
  ));
test('a failed check: failed', () =>
  assert.equal(status(evidence({ checks: [{ id: '1.1', ok: false }] })), 'failed'));
test('broken setup is not reported as an app failure', () =>
  assert.equal(status(evidence({ checks: [], brokenBy: 'timeout' })), 'rerun'));
test('an expected item without a check: review', () =>
  assert.equal(status(evidence({ checks: [{ id: '1.1', ok: true }] })), 'review'));
test('passed only on retry: review', () => assert.equal(status(evidence({ retry: 1 })), 'review'));
test('an AI note: review; a note on another case: ignored', () => {
  assert.equal(status(evidence(), [{ ref: 'X-1', expected: '1.1', note: text('weak') }]), 'review');
  assert.equal(status(evidence(), [{ ref: 'X-2', expected: '1.1', note: text('weak') }]), 'ready');
});
