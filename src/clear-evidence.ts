import { rmSync } from 'node:fs';

/** Evidence of an earlier run must never be mistaken for this one. */
export default function clearEvidence() {
  rmSync('evidence', { recursive: true, force: true });
}
