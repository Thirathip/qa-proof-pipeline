import { type AiNote, fingerprint, type TestCase, type Text } from './design.ts';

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
  reasons: Text[];
}

/** Decides how much of a person's attention a result needs. It never decides that a case passed. */
export function classify(
  testCase: TestCase,
  evidence: Evidence | undefined,
  notes: AiNote[],
): Verdict {
  if (!evidence) return rerun('ยังไม่มีผลรัน', 'No evidence. The case has not been run.');
  if (evidence.fingerprint !== fingerprint(testCase))
    return rerun('เคสถูกแก้หลังรัน', 'The case was edited after this run.');

  const failed = evidence.checks.filter((check) => !check.ok);
  if (failed.length)
    return {
      status: 'failed',
      reasons: failed.map(({ id }) => ({
        th: `E${id} ไม่ตรงกับ Expected`,
        en: `Expected ${id} was not met.`,
      })),
    };
  if (evidence.brokenBy)
    return rerun(
      `เทสหยุดก่อนจบ: ${evidence.brokenBy}`,
      `The test broke before it finished: ${evidence.brokenBy}`,
    );

  const proved = new Set(evidence.checks.map(({ id }) => id));
  const reasons = testCase.steps
    .flatMap(({ expected }) => expected)
    .filter(({ id }) => !proved.has(id))
    .map(({ id }) => ({ th: `ไม่มีเทสเช็ค E${id}`, en: `No check covers expected ${id}.` }));
  if (evidence.retry > 0)
    reasons.push({
      th: 'รอบแรกไม่ผ่าน ผ่านตอนรันซ้ำ',
      en: 'Failed first, then passed on a retry.',
    });
  for (const { ref, expected, note } of notes)
    if (ref === testCase.ref)
      reasons.push({
        th: `AI ไม่แน่ใจ E${expected}: ${note.th}`,
        en: `AI note on ${expected}: ${note.en}`,
      });
  return { status: reasons.length ? 'review' : 'ready', reasons };
}

const rerun = (th: string, en: string): Verdict => ({ status: 'rerun', reasons: [{ th, en }] });
