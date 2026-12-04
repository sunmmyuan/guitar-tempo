import type { RhythmId } from "./rhythm";
import type { ScoreCell, ScoreLine, ScoreNote, ScoreState } from "./score";

const note = (string: number, fret: number): ScoreNote => ({ string, fret, mute: false, techs: [] });
const cell = (rhythm: RhythmId, notes: ScoreNote[]): ScoreCell => ({ rhythm, notes });
const line = (first: ScoreCell[], second: ScoreCell[]): ScoreLine => ({ measures: [{ cells: first }, { cells: second }] });

// Open-position notes: C4 and D4 on the B string, E4–C5 on the high e string.
const C4 = note(4, 1);
const D4 = note(4, 3);
const E4 = note(5, 0);
const F4 = note(5, 1);
const G4 = note(5, 3);
const A4 = note(5, 5);

export type Preset = {
  id: string;
  name: string;
  hint: string;
  make: () => ScoreState;
};

export const PRESETS: Preset[] = [
  {
    id: "twinkle",
    name: "小星星",
    hint: "单音旋律，练稳定按弦",
    make: () => ({
      numerator: 4,
      denominator: 4,
      lines: [
        line(
          [cell("quarter", [C4]), cell("quarter", [C4]), cell("quarter", [G4]), cell("quarter", [G4])],
          [cell("quarter", [A4]), cell("quarter", [A4]), cell("half", [G4])],
        ),
        line(
          [cell("quarter", [F4]), cell("quarter", [F4]), cell("quarter", [E4]), cell("quarter", [E4])],
          [cell("quarter", [D4]), cell("quarter", [D4]), cell("half", [C4])],
        ),
      ],
    }),
  },
  {
    id: "pentatonic",
    name: "五声上下行",
    hint: "C 大调五声，八分音符",
    make: () => {
      const highG = note(5, 3);
      const highA = note(5, 5);
      return {
        numerator: 4,
        denominator: 4,
        lines: [
          line(
            [cell("eighths", [C4, D4]), cell("eighths", [E4, highG]), cell("eighths", [highA, highG]), cell("eighths", [E4, D4])],
            [cell("half", [C4]), cell("restH", [])],
          ),
        ],
      };
    },
  },
  {
    id: "spider",
    name: "爬格子热身",
    hint: "1–4 品，活动左手手指",
    make: () => {
      const low = (fret: number) => note(0, fret);
      const next = (fret: number) => note(1, fret);
      return {
        numerator: 4,
        denominator: 4,
        lines: [
          line(
            [cell("eighths", [low(1), low(2)]), cell("eighths", [low(3), low(4)]), cell("eighths", [low(1), low(2)]), cell("eighths", [low(3), low(4)])],
            [cell("eighths", [next(1), next(2)]), cell("eighths", [next(3), next(4)]), cell("eighths", [next(1), next(2)]), cell("eighths", [next(3), next(4)])],
          ),
        ],
      };
    },
  },
];
