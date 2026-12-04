import { blankScore, fitScoreCells, MEASURES_PER_LINE, NOTE_TECHS, type NoteTech, type ScoreState } from "./model/score";
import { fitCells, isRhythmId, resizeAccents, type Accent, type RhythmId } from "./model/rhythm";
import type { ScaleId } from "./model/theory";

export type MetroState = {
  bpm: number;
  numerator: number;
  denominator: number;
  accents: Accent[];
  cells: RhythmId[];
  volume: number;
  muted: boolean;
  ramp: boolean;
};

export type FretMode = "view" | "name" | "ear" | "chord" | "boxes" | "changes" | "tech";

export type FretState = {
  mode: FretMode;
  root: number;
  scale: ScaleId | null;
  correct: Record<string, number>;
};

export type SavedState = {
  version: 1;
  metro: MetroState;
  score: ScoreState;
  fret: FretState;
};

const KEY = "qinfang-v1";

export function defaultState(): SavedState {
  return {
    version: 1,
    metro: {
      bpm: 80,
      numerator: 4,
      denominator: 4,
      accents: ["accent", "normal", "normal", "normal"],
      cells: ["quarter", "quarter", "quarter", "quarter"],
      volume: 0.9,
      muted: false,
      ramp: false,
    },
    score: blankScore(),
    fret: { mode: "view", root: 0, scale: "minPen", correct: {} },
  };
}

function isAccent(value: unknown): value is Accent {
  return value === "accent" || value === "normal" || value === "mute";
}

function isMode(value: unknown): value is FretMode {
  return value === "view" || value === "name" || value === "ear" || value === "chord" || value === "boxes" || value === "changes" || value === "tech";
}

function isScale(value: unknown): value is ScaleId {
  return value === "major" || value === "minor" || value === "majPen" || value === "minPen" || value === "blues";
}

export function sanitize(input: unknown): SavedState | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Partial<SavedState>;
  if (raw.version !== 1 || !raw.metro || !raw.score || !raw.fret) return null;
  const numerator = clampInt(raw.metro.numerator, 2, 12);
  const denominator = [2, 4, 8, 16].includes(raw.metro.denominator) ? raw.metro.denominator : 4;
  const cells = Array.isArray(raw.metro.cells) ? raw.metro.cells.filter((id): id is RhythmId => typeof id === "string" && isRhythmId(id)) : [];
  const accents = Array.isArray(raw.metro.accents) ? raw.metro.accents.filter(isAccent) : [];
  const scoreNumerator = clampInt(raw.score.numerator, 2, 12);
  const scoreDenominator = [2, 4, 8, 16].includes(raw.score.denominator) ? raw.score.denominator : 4;
  const lines = Array.isArray(raw.score.lines) ? raw.score.lines : [];
  if (!lines.length) return null;
  const score: ScoreState = {
    numerator: scoreNumerator,
    denominator: scoreDenominator,
    lines: lines.map((line) => {
      // Keep saved lines that already hold more measures than the current default.
      const count = Math.max(MEASURES_PER_LINE, Array.isArray(line?.measures) ? line.measures.length : 0);
      return {
        measures: Array.from({ length: count }, (_, index) => {
          const measure = line?.measures?.[index];
          const source = Array.isArray(measure?.cells) ? measure.cells : [];
          const cells = source.flatMap((cell) => {
            if (!cell || typeof cell.rhythm !== "string" || !isRhythmId(cell.rhythm)) return [];
            const notes = Array.isArray(cell.notes)
              ? cell.notes.map((note) => ({
                  string: clampInt(note?.string, 0, 5),
                  fret: note?.fret == null ? null : clampInt(note.fret, 0, 24),
                  mute: Boolean(note?.mute),
                  techs: readTechs(note?.techs),
                }))
              : [];
            return [{ rhythm: cell.rhythm, notes }];
          });
          return { cells: fitScoreCells(cells, scoreNumerator, scoreDenominator) };
        }),
      };
    }),
  };
  return {
    version: 1,
    metro: {
      bpm: clampInt(raw.metro.bpm, 30, 300),
      numerator,
      denominator,
      accents: resizeAccents(accents, numerator),
      cells: fitCells(cells, numerator, denominator),
      volume: clampFloat(raw.metro.volume, 0, 1, 0.9),
      muted: Boolean(raw.metro.muted),
      ramp: Boolean(raw.metro.ramp),
    },
    score,
    fret: {
      mode: isMode(raw.fret.mode) ? raw.fret.mode : "view",
      root: clampInt(raw.fret.root, 0, 11),
      scale: raw.fret.scale == null ? null : isScale(raw.fret.scale) ? raw.fret.scale : null,
      correct: raw.fret.correct && typeof raw.fret.correct === "object" ? Object.fromEntries(
        Object.entries(raw.fret.correct).filter((entry): entry is [string, number] => typeof entry[1] === "number"),
      ) : {},
    },
  };
}

function readTechs(value: unknown): NoteTech[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set(NOTE_TECHS.map((item) => item.id));
  const out: NoteTech[] = [];
  for (const item of value) {
    if (typeof item === "string" && allowed.has(item as NoteTech) && !out.includes(item as NoteTech)) out.push(item as NoteTech);
  }
  return out;
}

function clampInt(value: unknown, min: number, max: number): number {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, number));
}

function clampFloat(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function loadState(): SavedState {
  try {
    const parsed = sanitize(JSON.parse(localStorage.getItem(KEY) ?? ""));
    return parsed ?? defaultState();
  } catch {
    return defaultState();
  }
}

export function saveState(state: SavedState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Private mode or full storage: keep the session working without saving.
  }
}
