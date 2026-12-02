import { lowestFret, midiAt, pitchClass } from "./theory";

export type BoxDot = {
  string: number;
  fret: number;
  box: number;
  root: boolean;
};

/** Fret offsets from the minor-pentatonic root on the 6th string. */
const MINOR_PENT_BOXES: { string: number; delta: number }[][] = [
  [
    { string: 0, delta: 0 }, { string: 0, delta: 3 },
    { string: 1, delta: 0 }, { string: 1, delta: 2 },
    { string: 2, delta: 0 }, { string: 2, delta: 2 },
    { string: 3, delta: 0 }, { string: 3, delta: 2 },
    { string: 4, delta: 0 }, { string: 4, delta: 3 },
    { string: 5, delta: 0 }, { string: 5, delta: 3 },
  ],
  [
    { string: 0, delta: 3 }, { string: 0, delta: 5 },
    { string: 1, delta: 2 }, { string: 1, delta: 5 },
    { string: 2, delta: 2 }, { string: 2, delta: 5 },
    { string: 3, delta: 2 }, { string: 3, delta: 4 },
    { string: 4, delta: 3 }, { string: 4, delta: 5 },
    { string: 5, delta: 3 }, { string: 5, delta: 5 },
  ],
  [
    { string: 0, delta: 5 }, { string: 0, delta: 7 },
    { string: 1, delta: 5 }, { string: 1, delta: 7 },
    { string: 2, delta: 5 }, { string: 2, delta: 7 },
    { string: 3, delta: 4 }, { string: 3, delta: 7 },
    { string: 4, delta: 5 }, { string: 4, delta: 8 },
    { string: 5, delta: 5 }, { string: 5, delta: 7 },
  ],
  [
    { string: 0, delta: 7 }, { string: 0, delta: 10 },
    { string: 1, delta: 7 }, { string: 1, delta: 10 },
    { string: 2, delta: 7 }, { string: 2, delta: 9 },
    { string: 3, delta: 7 }, { string: 3, delta: 9 },
    { string: 4, delta: 8 }, { string: 4, delta: 10 },
    { string: 5, delta: 7 }, { string: 5, delta: 10 },
  ],
  [
    { string: 0, delta: 10 }, { string: 0, delta: 12 },
    { string: 1, delta: 10 }, { string: 1, delta: 12 },
    { string: 2, delta: 9 }, { string: 2, delta: 12 },
    { string: 3, delta: 9 }, { string: 3, delta: 11 },
    { string: 4, delta: 10 }, { string: 4, delta: 12 },
    { string: 5, delta: 10 }, { string: 5, delta: 12 },
  ],
];

const NATURAL_MINOR_BOX: { string: number; delta: number }[] = [
  { string: 0, delta: 0 }, { string: 0, delta: 2 }, { string: 0, delta: 3 },
  { string: 1, delta: 0 }, { string: 1, delta: 2 }, { string: 1, delta: 3 },
  { string: 2, delta: 0 }, { string: 2, delta: 2 }, { string: 2, delta: 4 },
  { string: 3, delta: 0 }, { string: 3, delta: 2 }, { string: 3, delta: 4 },
  { string: 4, delta: 0 }, { string: 4, delta: 1 }, { string: 4, delta: 3 },
  { string: 5, delta: 0 }, { string: 5, delta: 2 }, { string: 5, delta: 3 },
];

export function minorRootPc(rootPc: number, major: boolean): number {
  return major ? (rootPc + 9) % 12 : rootPc;
}

export function shiftRange(rootPc: number, major: boolean): { min: number; max: number } {
  const base = lowestFret(0, minorRootPc(rootPc, major));
  return { min: -base, max: 12 - base };
}

export function pentatonicDots(rootPc: number, major: boolean, shift: number): BoxDot[] {
  const minorPc = minorRootPc(rootPc, major);
  const base = lowestFret(0, minorPc) + shift;
  const dots: BoxDot[] = [];
  MINOR_PENT_BOXES.forEach((box, boxIndex) => {
    for (const dot of box) {
      const fret = base + dot.delta;
      if (fret < 0 || fret > 24) continue;
      const pc = pitchClass(midiAt(dot.string, fret));
      dots.push({ string: dot.string, fret, box: boxIndex, root: pc === rootPc });
    }
  });
  return dots;
}

export function naturalMinorDots(rootPc: number, shift: number): BoxDot[] {
  const base = lowestFret(0, rootPc) + shift;
  return NATURAL_MINOR_BOX.flatMap((dot) => {
    const fret = base + dot.delta;
    if (fret < 0 || fret > 24) return [];
    const pc = pitchClass(midiAt(dot.string, fret));
    return [{ string: dot.string, fret, box: 0, root: pc === rootPc }];
  });
}

export function naturalShiftRange(rootPc: number): { min: number; max: number } {
  const base = lowestFret(0, rootPc);
  return { min: -base, max: 20 - base };
}
