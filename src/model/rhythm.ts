export type RhythmId =
  | "whole"
  | "half"
  | "quarter"
  | "eighths"
  | "e16"
  | "s8"
  | "sixteenths"
  | "dot8"
  | "sdot"
  | "off"
  | "trip"
  | "restW"
  | "restH"
  | "restQ";

export type Accent = "accent" | "normal" | "mute";

export type Onset = {
  /** Attack position inside the cell, from 0 to 1. */
  pos: number;
  /** Length of this onset, in sixteenth notes. */
  span: number;
  rest: boolean;
  /** VexFlow duration token without a rest suffix. */
  vex: string;
  tuplet?: boolean;
};

export type RhythmCell = {
  id: RhythmId;
  label: string;
  sixteenths: number;
  onsets: Onset[];
};

type Step = { len: number; rest?: boolean; tuplet?: boolean };

function vexOf(len: number): string {
  if (len === 16) return "w";
  if (len === 8) return "h";
  if (len === 4) return "q";
  if (len === 3) return "8d";
  if (len === 2) return "8";
  if (len === 1) return "16";
  throw new Error(`bad note length ${len}`);
}

function cell(id: RhythmId, label: string, steps: Step[]): RhythmCell {
  const raw = steps.reduce((sum, step) => sum + step.len, 0);
  const sixteenths = Math.abs(raw - Math.round(raw)) < 1e-6 ? Math.round(raw) : raw;
  let cursor = 0;
  const onsets = steps.map((step) => {
    const onset: Onset = {
      pos: cursor / sixteenths,
      span: step.len,
      rest: Boolean(step.rest),
      vex: step.tuplet ? "8" : vexOf(step.len),
      tuplet: step.tuplet,
    };
    cursor += step.len;
    return onset;
  });
  return { id, label, sixteenths, onsets };
}

export const RHYTHMS: RhythmCell[] = [
  cell("whole", "全音", [{ len: 16 }]),
  cell("half", "二分", [{ len: 8 }]),
  cell("quarter", "四分", [{ len: 4 }]),
  cell("eighths", "平八", [{ len: 2 }, { len: 2 }]),
  cell("e16", "前八后十六", [{ len: 2 }, { len: 1 }, { len: 1 }]),
  cell("s8", "前十六后八", [{ len: 1 }, { len: 1 }, { len: 2 }]),
  cell("sixteenths", "平十六", [{ len: 1 }, { len: 1 }, { len: 1 }, { len: 1 }]),
  cell("dot8", "前附点", [{ len: 3 }, { len: 1 }]),
  cell("sdot", "后附点", [{ len: 1 }, { len: 3 }]),
  cell("off", "反拍", [{ len: 2, rest: true }, { len: 2 }]),
  cell("trip", "三连音", [{ len: 4 / 3, tuplet: true }, { len: 4 / 3, tuplet: true }, { len: 4 / 3, tuplet: true }]),
  cell("restW", "全休止", [{ len: 16, rest: true }]),
  cell("restH", "二分休止", [{ len: 8, rest: true }]),
  cell("restQ", "四分休止", [{ len: 4, rest: true }]),
];

const byId = new Map(RHYTHMS.map((item) => [item.id, item]));

export function rhythmById(id: RhythmId): RhythmCell {
  const cell = byId.get(id);
  if (!cell) throw new Error(`unknown rhythm ${id}`);
  return cell;
}

export function isRhythmId(value: string): value is RhythmId {
  return byId.has(value as RhythmId);
}

export function measureSixteenths(numerator: number, denominator: number): number {
  return numerator * (16 / denominator);
}

export function usedSixteenths(ids: RhythmId[]): number {
  return ids.reduce((sum, id) => sum + rhythmById(id).sixteenths, 0);
}

export function canAppend(ids: RhythmId[], id: RhythmId, numerator: number, denominator: number): boolean {
  return usedSixteenths(ids) + rhythmById(id).sixteenths <= measureSixteenths(numerator, denominator);
}

export function fillBar(id: RhythmId, numerator: number, denominator: number): RhythmId[] | null {
  const total = measureSixteenths(numerator, denominator);
  const size = rhythmById(id).sixteenths;
  if (total % size !== 0) return null;
  return Array.from({ length: total / size }, () => id);
}

export function fitCells(ids: RhythmId[], numerator: number, denominator: number): RhythmId[] {
  const max = measureSixteenths(numerator, denominator);
  const out: RhythmId[] = [];
  let used = 0;
  for (const id of ids) {
    const size = rhythmById(id).sixteenths;
    if (used + size > max) break;
    out.push(id);
    used += size;
  }
  return out;
}

export function resizeAccents(previous: Accent[], numerator: number): Accent[] {
  const next = previous.slice(0, numerator);
  while (next.length < numerator) next.push(next.length === 0 ? "accent" : "normal");
  return next;
}

export function formatQuarters(sixteenthsLeft: number): string {
  const quarters = sixteenthsLeft / 4;
  if (Math.abs(quarters - Math.round(quarters)) < 1e-6) return String(Math.round(quarters));
  return String(Math.round(quarters * 100) / 100);
}

export function restTokens(sixteenths: number): string[] {
  const out: string[] = [];
  let left = sixteenths;
  const sizes: [number, string][] = [
    [16, "w"],
    [8, "h"],
    [4, "q"],
    [2, "8"],
    [1, "16"],
  ];
  for (const [size, token] of sizes) {
    while (left >= size) {
      out.push(token);
      left -= size;
    }
  }
  return out;
}

export type ClickKind = "accent" | "normal" | "soft";

export type ClickEvent = {
  offset: number;
  /** Sounding length in seconds, matching the written note. */
  duration: number;
  kind: ClickKind;
  cell: number;
};

export function buildCustomClicks(
  cells: RhythmId[],
  bpm: number,
  numerator: number,
  denominator: number,
  accents: Accent[],
): { events: ClickEvent[]; measureSec: number } {
  const sixteenth = 60 / bpm / 4;
  const beatLength = 16 / denominator;
  let cursor = 0;
  const sounded = new Set<number>();
  const events: ClickEvent[] = [];
  cells.forEach((id, cell) => {
    const rhythm = rhythmById(id);
    for (const onset of rhythm.onsets) {
      if (onset.rest) continue;
      const at = cursor + onset.pos * rhythm.sixteenths;
      const beat = Math.min(numerator - 1, Math.floor(at / beatLength + 1e-6));
      const accent = accents[beat] ?? "normal";
      if (accent === "mute") continue;
      const kind: ClickKind = sounded.has(beat) ? "soft" : accent;
      sounded.add(beat);
      events.push({ offset: at * sixteenth, duration: onset.span * sixteenth, kind, cell });
    }
    cursor += rhythm.sixteenths;
  });
  return { events, measureSec: measureSixteenths(numerator, denominator) * sixteenth };
}

export function buildBeatClicks(
  bpm: number,
  numerator: number,
  denominator: number,
  accents: Accent[],
): { events: ClickEvent[]; measureSec: number } {
  const beatSix = 16 / denominator;
  const sixteenth = 60 / bpm / 4;
  const events: ClickEvent[] = [];
  for (let beat = 0; beat < numerator; beat += 1) {
    const accent = accents[beat] ?? "normal";
    if (accent === "mute") continue;
    events.push({ offset: beat * beatSix * sixteenth, duration: beatSix * sixteenth, kind: accent, cell: beat });
  }
  return { events, measureSec: numerator * beatSix * sixteenth };
}

export function cellIndexAt(cells: RhythmId[], sixteenths: number): number {
  let cursor = 0;
  for (let index = 0; index < cells.length; index += 1) {
    const size = rhythmById(cells[index]).sixteenths;
    if (sixteenths < cursor + size - 1e-6) return index;
    cursor += size;
  }
  return -1;
}
