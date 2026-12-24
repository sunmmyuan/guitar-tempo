import { JSDOM } from "jsdom";
import { CHORD_LIBRARY, CHORD_QUALITIES, CHORD_ROOTS, fingeringText, judgeChord, lessonById, shapeAt, CAGED } from "../src/model/chords.ts";
import { PROGRESSIONS, progressionChords } from "../src/model/progressions.ts";
import { buildCustomClicks, fillBar, measureSixteenths, RHYTHMS, usedSixteenths } from "../src/model/rhythm.ts";
import { drawRhythm } from "../src/components/RhythmMark.tsx";
import { chromaFromDb, pitchFromTimeDomain } from "../src/audio/pitch.ts";
import { describeHz, midiAt } from "../src/model/theory.ts";
import { blankLine, emptyNotes } from "../src/model/score.ts";
import { renderLine, renderRhythmLine } from "../src/score/render.ts";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

const quarters = ["quarter", "eighths", "dot8", "sixteenths"] as const;
assert(usedSixteenths([...quarters]) === 16, "4/4 example bar should fill 16 sixteenths");
assert(fillBar("whole", 4, 4)?.length === 1, "whole note fills 4/4");
assert(fillBar("half", 4, 4)?.length === 2, "two half notes fill 4/4");
assert(fillBar("whole", 3, 4) === null, "whole note does not fit 3/4");
assert(measureSixteenths(6, 8) === 12, "6/8 is three quarter-lengths");
assert(measureSixteenths(7, 8) === 14, "7/8 length");

const accents = ["normal", "normal", "normal", "normal"] as const;
const frontSixteenth = buildCustomClicks(["s8"], 60, 4, 4, [...accents]);
assert(frontSixteenth.events.map((event) => event.offset).join(",") === "0,0.25,0.5", "前十六后八 is short short long");
assert(frontSixteenth.events.map((event) => event.duration).join(",") === "0.25,0.25,0.5", "前十六后八 holds the last note");
const frontEighth = buildCustomClicks(["e16"], 60, 4, 4, [...accents]);
assert(frontEighth.events.map((event) => event.offset).join(",") === "0,0.5,0.75", "前八后十六 is long short short");
assert(frontEighth.events.map((event) => event.duration).join(",") === "0.5,0.25,0.25", "前八后十六 holds the first note");

function sine(frequency: number, sampleRate: number, length: number) {
  const buffer = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    buffer[index] = Math.sin((2 * Math.PI * frequency * index) / sampleRate) * 0.4;
  }
  return buffer;
}

for (const [frequency, midi] of [[440, 69], [82.41, 40], [329.63, 64], [1174.66, 86]] as const) {
  const heard = describeHz(pitchFromTimeDomain(sine(frequency, 48000, 4096), 48000) ?? Number.NaN);
  assert(heard?.midi === midi, `expected midi ${midi} for ${frequency}Hz, got ${heard?.midi}`);
}

function spectrum(partials: { hz: number; db: number }[]) {
  const fftSize = 8192;
  const sampleRate = 48000;
  const decibels = new Float32Array(fftSize / 2).fill(-120);
  for (const partial of partials) {
    const bin = Math.round((partial.hz * fftSize) / sampleRate);
    if (bin > 0 && bin < decibels.length) decibels[bin] = Math.max(decibels[bin], partial.db);
  }
  return decibels;
}

function tone(midi: number, db: number, harmonics = true) {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const partials = [{ hz, db }];
  if (harmonics) {
    partials.push({ hz: hz * 2, db: db - 8 }, { hz: hz * 3, db: db - 14 }, { hz: hz * 4, db: db - 18 }, { hz: hz * 5, db: db - 24 });
  }
  return partials;
}

const cMajor = spectrum([...tone(60, -12), ...tone(64, -14), ...tone(67, -13)]);
const cJudge = judgeChord(chromaFromDb(cMajor, 48000), [0, 4, 7]);
assert(cJudge.ok, `C major should match, heard ${cJudge.heard} missing ${cJudge.missing} extra ${cJudge.extra}`);

const eMinor = spectrum([...tone(64, -12), ...tone(67, -13), ...tone(71, -14)]);
const eJudge = judgeChord(chromaFromDb(eMinor, 48000), lessonById("Em").pcs);
assert(eJudge.ok, `Em should match, heard ${eJudge.heard} missing ${eJudge.missing} extra ${eJudge.extra}`);

for (const id of ["C", "G", "D", "A", "E", "Am", "Em", "Dm", "F"]) {
  const chord = lessonById(id);
  const partials = chord.frets.flatMap((fret, stringIndex) => (fret == null ? [] : tone(midiAt(stringIndex, fret), -12 - stringIndex)));
  const judged = judgeChord(chromaFromDb(spectrum(partials), 48000), chord.pcs);
  assert(judged.ok, `${id} should match, heard ${judged.heard} missing ${judged.missing} extra ${judged.extra}`);
}

for (const shape of CAGED) {
  const open = shapeAt(shape, 0);
  assert(open.pcs.length === 3, `${shape.id} open shape should be a triad`);
}

assert(CHORD_LIBRARY.length === CHORD_ROOTS.length * CHORD_QUALITIES.length, "all root/quality pairs build a chord");
assert(lessonById("G7").pcs.join(",") === "7,11,2,5", "G7 is G B D F");
assert(fingeringText(lessonById("G7").frets) === "3 2 0 0 0 1", "open G7 is 3 2 0 0 0 1 from the 6th to 1st string");
assert(fingeringText(lessonById("C").frets) === "× 3 2 0 1 0", "open C is × 3 2 0 1 0");
assert(lessonById("Dm7").pcs.join(",") === "2,5,9,0", "Dm7 is D F A C");
assert(lessonById("Bb7").pcs.length === 4, "Bb7 has four chord tones");
const twoFiveOne = PROGRESSIONS.find((item) => item.id === "251")!;
assert(progressionChords(0, twoFiveOne).map((chord) => chord.name).join(" ") === "Dm7 G7 Cmaj7", "2-5-1 in C is Dm7 G7 Cmaj7");
assert(progressionChords(7, PROGRESSIONS[0]).map((chord) => chord.name).join(" ") === "G D Em C", "1-5-6-4 in G is G D Em C");

const dom = new JSDOM("<!doctype html><div id='host'></div>");
dom.window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 12, height: 12 });
dom.window.SVGElement.prototype.getComputedTextLength = () => 12;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.SVGElement = dom.window.SVGElement;
globalThis.Element = dom.window.Element;
const host = dom.window.document.getElementById("host") as HTMLDivElement;
const line = blankLine();
line.measures[0].cells = [
  { rhythm: "quarter", notes: [{ string: 4, fret: 1, mute: false, techs: [] }] },
  { rhythm: "eighths", notes: emptyNotes("eighths").map((note, index) => ({ ...note, fret: index })) },
  { rhythm: "e16", notes: emptyNotes("e16") },
  {
    rhythm: "s8",
    notes: emptyNotes("s8").map((note, index) => ({
      ...note,
      fret: index + 2,
      techs: index === 0 ? ["slide" as const, "vibrato" as const] : index === 1 ? ["bend" as const] : ["slur" as const],
    })),
  },
];
line.measures[1].cells = [
  { rhythm: "half", notes: [{ string: 0, fret: 3, mute: false, techs: [] }] },
  { rhythm: "trip", notes: emptyNotes("trip").map((note, index) => ({ ...note, fret: 5 + index })) },
  { rhythm: "off", notes: [{ string: 5, fret: 0, mute: false, techs: [] }] },
];
renderLine(host, line, 4, 4);
const svg = host.querySelector("svg")?.innerHTML ?? "";
assert(svg.length > 100, "score svg should render");
const rhythmHost = dom.window.document.createElement("div") as HTMLDivElement;
dom.window.document.body.append(rhythmHost);
const rhythm = blankLine();
rhythm.measures[0].cells = [
  { rhythm: "quarter", notes: [] },
  { rhythm: "eighths", notes: [] },
  { rhythm: "e16", notes: [] },
  { rhythm: "trip", notes: [] },
];
rhythm.measures[1].cells = [{ rhythm: "whole", notes: [] }];
rhythm.measures[0].chord = "G7";
renderRhythmLine(rhythmHost, rhythm, 4, 4);
const rhythmSvg = rhythmHost.querySelector("svg")?.innerHTML ?? "";
assert(rhythmSvg.length > 100, "rhythm svg should render");
assert(rhythmSvg.includes("vf-stavenote"), "rhythm notes should be drawn");
assert(rhythmSvg.includes("beam"), "rhythm eighth notes should be beamed");
assert(rhythmSvg.includes("G7"), "chord symbol should render above the rhythm staff");
assert(svg.includes("beam"), "eighths and sixteenths should be beamed");
assert(svg.includes("data-note"), "staff notes should be tappable");
for (const rhythm of RHYTHMS) {
  const glyph = dom.window.document.createElement("div") as HTMLDivElement;
  dom.window.document.body.append(glyph);
  drawRhythm(glyph, rhythm.id);
  const drawn = glyph.querySelector("svg")?.innerHTML ?? "";
  assert(drawn.includes("vf-stavenote"), `${rhythm.label} should be drawn by VexFlow`);
}
const beamed = dom.window.document.createElement("div") as HTMLDivElement;
drawRhythm(beamed, "e16");
assert((beamed.querySelector("svg")?.innerHTML ?? "").includes("beam"), "前八后十六 glyph should be beamed");
assert(midiAt(1, 0) === 45, "A string open is A2");

console.log("checks passed");
