import { measureSixteenths, rhythmById, type RhythmId } from "./rhythm";

export type NoteTech =
  | "hammer"
  | "pull"
  | "slide"
  | "slur"
  | "bend"
  | "bendHalf"
  | "release"
  | "vibrato"
  | "palm"
  | "harmonic"
  | "tap";

export type TechGroup = "link" | "bend" | "note";

export const NOTE_TECHS: { id: NoteTech; label: string; mark: string; group: TechGroup }[] = [
  { id: "hammer", label: "击弦", mark: "H", group: "link" },
  { id: "pull", label: "勾弦", mark: "P", group: "link" },
  { id: "slide", label: "滑音", mark: "/", group: "link" },
  { id: "slur", label: "连音", mark: "⌒", group: "link" },
  { id: "bend", label: "推全音", mark: "1", group: "bend" },
  { id: "bendHalf", label: "推半音", mark: "½", group: "bend" },
  { id: "release", label: "放弦", mark: "↓", group: "bend" },
  { id: "vibrato", label: "颤音", mark: "〜", group: "note" },
  { id: "palm", label: "闷音", mark: "PM", group: "note" },
  { id: "harmonic", label: "泛音", mark: "<>", group: "note" },
  { id: "tap", label: "点弦", mark: "T", group: "note" },
];

const TECH_GROUPS: Record<TechGroup, NoteTech[]> = {
  link: ["hammer", "pull", "slide", "slur"],
  bend: ["bend", "bendHalf", "release"],
  note: [],
};

export function withTech(current: NoteTech[], tech: NoteTech): NoteTech[] {
  const group = NOTE_TECHS.find((item) => item.id === tech)?.group ?? "note";
  const replaced = TECH_GROUPS[group];
  return [...current.filter((item) => item !== tech && !replaced.includes(item)), tech];
}

export function withoutTech(current: NoteTech[], tech: NoteTech): NoteTech[] {
  return current.filter((item) => item !== tech);
}

export type ScoreNote = {
  string: number;
  fret: number | null;
  mute: boolean;
  techs: NoteTech[];
};

export function blankNote(): ScoreNote {
  return { string: 4, fret: null, mute: false, techs: [] };
}

export type ScoreCell = {
  rhythm: RhythmId;
  notes: ScoreNote[];
};

export type ScoreMeasure = {
  cells: ScoreCell[];
  /** Optional chord symbol shown above the measure, e.g. "G7". */
  chord?: string;
};

export type ScoreLine = {
  measures: ScoreMeasure[];
};

export type ScoreState = {
  numerator: number;
  denominator: number;
  lines: ScoreLine[];
};

export const MEASURES_PER_LINE = 2;

function blankMeasure(): ScoreMeasure {
  return { cells: [] };
}

export function blankLine(): ScoreLine {
  return { measures: Array.from({ length: MEASURES_PER_LINE }, () => blankMeasure()) };
}

export function blankScore(): ScoreState {
  return { numerator: 4, denominator: 4, lines: [blankLine()] };
}

export function emptyNotes(id: RhythmId): ScoreNote[] {
  const count = rhythmById(id).onsets.filter((onset) => !onset.rest).length;
  return Array.from({ length: count }, () => blankNote());
}

export function fitScoreCells(cells: ScoreCell[], numerator: number, denominator: number): ScoreCell[] {
  const max = measureSixteenths(numerator, denominator);
  const kept: ScoreCell[] = [];
  let used = 0;
  for (const cell of cells) {
    const size = rhythmById(cell.rhythm).sixteenths;
    if (used + size > max) break;
    kept.push(cell);
    used += size;
  }
  return kept;
}
