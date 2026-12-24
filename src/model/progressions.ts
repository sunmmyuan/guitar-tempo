import { CHORD_ROOTS, chordFor, type ChordQualityId, type LessonChord } from "./chords";

export type ProgressionStep = { degree: string; offset: number; quality: ChordQualityId };

export type Progression = {
  id: string;
  name: string;
  hint: string;
  steps: ProgressionStep[];
};

export const PROGRESSIONS: Progression[] = [
  {
    id: "pop",
    name: "流行 1–5–6–4",
    hint: "最常见的流行进行",
    steps: [
      { degree: "I", offset: 0, quality: "major" },
      { degree: "V", offset: 7, quality: "major" },
      { degree: "vi", offset: 9, quality: "minor" },
      { degree: "IV", offset: 5, quality: "major" },
    ],
  },
  {
    id: "canon",
    name: "卡农进行",
    hint: "1–5–6–3–4–1–4–5",
    steps: [
      { degree: "I", offset: 0, quality: "major" },
      { degree: "V", offset: 7, quality: "major" },
      { degree: "vi", offset: 9, quality: "minor" },
      { degree: "iii", offset: 4, quality: "minor" },
      { degree: "IV", offset: 5, quality: "major" },
      { degree: "I", offset: 0, quality: "major" },
      { degree: "IV", offset: 5, quality: "major" },
      { degree: "V", offset: 7, quality: "major" },
    ],
  },
  {
    id: "251",
    name: "2–5–1 终止",
    hint: "小七 → 属七 → 大七，听 G7 这类和弦",
    steps: [
      { degree: "ii", offset: 2, quality: "m7" },
      { degree: "V", offset: 7, quality: "7" },
      { degree: "I", offset: 0, quality: "maj7" },
    ],
  },
  {
    id: "blues",
    name: "12 小节蓝调",
    hint: "I7–IV7–V7，全是属七和弦",
    steps: [
      { degree: "I", offset: 0, quality: "7" },
      { degree: "IV", offset: 5, quality: "7" },
      { degree: "I", offset: 0, quality: "7" },
      { degree: "I", offset: 0, quality: "7" },
      { degree: "IV", offset: 5, quality: "7" },
      { degree: "IV", offset: 5, quality: "7" },
      { degree: "I", offset: 0, quality: "7" },
      { degree: "I", offset: 0, quality: "7" },
      { degree: "V", offset: 7, quality: "7" },
      { degree: "IV", offset: 5, quality: "7" },
      { degree: "I", offset: 0, quality: "7" },
      { degree: "V", offset: 7, quality: "7" },
    ],
  },
  {
    id: "rock",
    name: "摇滚 1–4–5",
    hint: "三和弦版：I–IV–V",
    steps: [
      { degree: "I", offset: 0, quality: "major" },
      { degree: "IV", offset: 5, quality: "major" },
      { degree: "V", offset: 7, quality: "major" },
    ],
  },
  {
    id: "minor",
    name: "小调 1–6–3–7",
    hint: "自然小调 i–VI–III–VII",
    steps: [
      { degree: "i", offset: 0, quality: "minor" },
      { degree: "VI", offset: 8, quality: "major" },
      { degree: "III", offset: 3, quality: "major" },
      { degree: "VII", offset: 10, quality: "major" },
    ],
  },
  {
    id: "50s",
    name: "50 年代 1–6–4–5",
    hint: "老摇滚和早期流行",
    steps: [
      { degree: "I", offset: 0, quality: "major" },
      { degree: "vi", offset: 9, quality: "minor" },
      { degree: "IV", offset: 5, quality: "major" },
      { degree: "V", offset: 7, quality: "major" },
    ],
  },
];

export function progressionById(id: string): Progression {
  return PROGRESSIONS.find((item) => item.id === id) ?? PROGRESSIONS[0];
}

export function progressionChords(keyPc: number, progression: Progression): LessonChord[] {
  return progression.steps.map((step) => chordFor((keyPc + step.offset + 12) % 12, step.quality));
}

/** Chord-symbol root name for a key, e.g. C, Eb, F#. */
export function keyName(keyPc: number): string {
  return CHORD_ROOTS[((keyPc % 12) + 12) % 12];
}
