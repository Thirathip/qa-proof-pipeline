import { type AiNote, fingerprint, type TestCase } from './design.ts';

export interface Evidence {
  ref: string;
  fingerprint: string;
  browser: string;
  finishedAt: string;
  retry: number;
  /** Something broke outside a check: setup, an action, a timeout. */
  brokenBy?: string;
  steps: { number: number; screenshot: string }[];
  checks: { id: string; ok: boolean; expected?: string; received?: string }[];
}

export type Status = 'ready' | 'review' | 'failed' | 'rerun';

export interface Verdict {
  status: Status;
  reasons: string[];
}

/** Decides how much of a person's attention a result needs. It never decides that a case passed. */
export function classify(
  testCase: TestCase,
  evidence: Evidence | undefined,
  notes: AiNote[],
): Verdict {
  if (!evidence) return { status: 'rerun', reasons: ['No evidence. The case has not been run.'] };
  if (evidence.fingerprint !== fingerprint(testCase))
    return { status: 'rerun', reasons: ['The case was edited after this run.'] };

  const failed = evidence.checks.filter((check) => !check.ok);
  if (failed.length)
    return {
      status: 'failed',
      reasons: failed.map(({ id }) => `Expected ${id} was not met.`),
    };
  if (evidence.brokenBy)
    return {
      status: 'rerun',
      reasons: [`The test broke before it finished: ${evidence.brokenBy}`],
    };

  const proved = new Set(evidence.checks.map(({ id }) => id));
  const reasons = testCase.steps
    .flatMap(({ expected }) => expected)
    .filter(({ id }) => !proved.has(id))
    .map(({ id }) => `No check covers expected ${id}.`);
  if (evidence.retry > 0) reasons.push('Failed first, then passed on a retry.');
  reasons.push(
    ...notes
      .filter(({ ref }) => ref === testCase.ref)
      .map((n) => `AI note on ${n.expected}: ${n.note}`),
  );
  return reasons.length ? { status: 'review', reasons } : { status: 'ready', reasons: [] };
}
