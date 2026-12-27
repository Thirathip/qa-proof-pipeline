import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Every text a reader sees, in both languages of the pages. */
export interface Text {
  th: string;
  en: string;
}
export interface Expected {
  id: string;
  text: Text;
}
export interface Step {
  action: Text;
  data: string;
  expected: Expected[];
}
export interface TestCase {
  ref: string;
  module: string;
  title: Text;
  requirements: string[];
  technique: string;
  priority: string;
  knownBug?: string;
  precondition: Text;
  steps: Step[];
}
export interface Design {
  feature: string;
  requirements: { id: string; text: Text }[];
  modules: { key: string; label: Text }[];
  questions: { id: string; requirement: string; text: Text }[];
  /** A cell holds case refs, the id of an open question, or null when it does not apply. */
  coverage: { types: Text[]; fields: { name: string; cells: (string[] | string | null)[] }[] };
  cases: TestCase[];
}
export interface AiNote {
  ref: string;
  expected: string;
  note: Text;
}

const read = (file: string): unknown =>
  JSON.parse(readFileSync(new URL(`../design/${file}`, import.meta.url), 'utf8'));

export const loadDesign = () => read('checkout.json') as Design;
export const loadAiNotes = () => read('ai-notes.json') as AiNote[];

/** Changes when what the case asks for changes, so older evidence is recognised as outdated. */
export const fingerprint = ({ precondition, steps }: TestCase): string =>
  createHash('sha256').update(JSON.stringify({ precondition, steps })).digest('hex').slice(0, 12);
