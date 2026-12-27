import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export interface Expected {
  id: string;
  text: string;
}
export interface Step {
  action: string;
  expected: Expected[];
}
export interface TestCase {
  ref: string;
  title: string;
  requirements: string[];
  technique: string;
  priority: string;
  knownBug?: string;
  precondition: string;
  steps: Step[];
}
export interface Design {
  feature: string;
  requirements: { id: string; text: string }[];
  questions: { id: string; requirement: string; text: string }[];
  cases: TestCase[];
}
export interface AiNote {
  ref: string;
  expected: string;
  note: string;
}

const read = (file: string): unknown =>
  JSON.parse(readFileSync(new URL(`../design/${file}`, import.meta.url), 'utf8'));

export const loadDesign = () => read('checkout.json') as Design;
export const loadAiNotes = () => read('ai-notes.json') as AiNote[];

/** Changes when what the case asks for changes, so older evidence is recognised as outdated. */
export const fingerprint = ({ precondition, steps }: TestCase): string =>
  createHash('sha256').update(JSON.stringify({ precondition, steps })).digest('hex').slice(0, 12);
