export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

/** Low E to high E. Index 0 is the 6th string. */
export const STRING_MIDI = [40, 45, 50, 55, 59, 64];

export const STRING_LABELS = ["6", "5", "4", "3", "2", "1"];

export const MATCH_CENTS = 35;

export type ScaleId = "major" | "minor" | "majPen" | "minPen" | "blues";

export const SCALES: { id: ScaleId; label: string; intervals: number[] }[] = [
  { id: "major", label: "大调", intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: "minor", label: "自然小调", intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: "majPen", label: "大调五声", intervals: [0, 2, 4, 7, 9] },
  { id: "minPen", label: "小调五声", intervals: [0, 3, 5, 7, 10] },
  { id: "blues", label: "布鲁斯", intervals: [0, 3, 5, 6, 7, 10] },
];

export function pitchClass(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

export function midiAt(stringIndex: number, fret: number): number {
  return STRING_MIDI[stringIndex] + fret;
}

export function midiToName(midi: number): string {
  return `${NOTE_NAMES[pitchClass(midi)]}${Math.floor(midi / 12) - 1}`;
}

export function midiToVexKey(midi: number): string {
  const names = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];
  return `${names[pitchClass(midi)]}/${Math.floor(midi / 12) - 1}`;
}

export function accidentalOf(midi: number): "#" | null {
  return NOTE_NAMES[pitchClass(midi)].includes("#") ? "#" : null;
}

export type HzNote = {
  midi: number;
  cents: number;
  name: string;
  inTune: boolean;
};

export function describeHz(hz: number): HzNote | null {
  if (!Number.isFinite(hz) || hz < 70 || hz > 1500) return null;
  const midiFloat = 69 + 12 * Math.log2(hz / 440);
  const midi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - midi) * 100);
  return { midi, cents, name: midiToName(midi), inTune: Math.abs(cents) <= MATCH_CENTS };
}

export function positionsOf(
  predicate: (midi: number) => boolean,
  maxFret = 24,
): { string: number; fret: number; midi: number }[] {
  const found: { string: number; fret: number; midi: number }[] = [];
  for (let stringIndex = 0; stringIndex < 6; stringIndex += 1) {
    for (let fret = 0; fret <= maxFret; fret += 1) {
      const midi = midiAt(stringIndex, fret);
      if (predicate(midi)) found.push({ string: stringIndex, fret, midi });
    }
  }
  return found;
}

export function lowestFret(stringIndex: number, pc: number): number {
  const open = pitchClass(STRING_MIDI[stringIndex]);
  return (pc - open + 12) % 12;
}

export function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}
