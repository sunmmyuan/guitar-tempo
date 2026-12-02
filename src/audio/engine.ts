import type { ClickEvent, ClickKind } from "../model/rhythm";
import accentUrl from "../assets/clicks/mokugyo-accent.wav";
import normalUrl from "../assets/clicks/mokugyo-normal.wav";
import softUrl from "../assets/clicks/mokugyo-sub.wav";

let context: AudioContext | null = null;
let referenceUntil = 0;

export function getAudio(): AudioContext {
  if (!context) context = new AudioContext();
  return context;
}

export async function resumeAudio(): Promise<AudioContext> {
  const audio = getAudio();
  if (audio.state !== "running") await audio.resume();
  return audio;
}

export function referenceBlocking(): boolean {
  return performance.now() < referenceUntil;
}

// Temple-block (木鱼) one-shots from Rhythm Metronome, CC0.
// https://rhythm-metronome.com/sozai/
const CLICKS: Record<ClickKind, { url: string; gain: number }> = {
  accent: { url: accentUrl, gain: 1.05 },
  normal: { url: normalUrl, gain: 1.2 },
  soft: { url: softUrl, gain: 2.2 },
};

const clickBuffers = new Map<AudioContext, Partial<Record<ClickKind, AudioBuffer>>>();
const clickLoads = new Map<AudioContext, Promise<void>>();

function readyClicks(audio: AudioContext): Promise<void> {
  const existing = clickLoads.get(audio);
  if (existing) return existing;
  const load = Promise.all(
    (Object.keys(CLICKS) as ClickKind[]).map(async (kind) => {
      const response = await fetch(CLICKS[kind].url);
      if (!response.ok) throw new Error("木鱼录音没有加载出来");
      const encoded = await response.arrayBuffer();
      const buffer = await audio.decodeAudioData(encoded.slice(0));
      const set = clickBuffers.get(audio) ?? {};
      set[kind] = buffer;
      clickBuffers.set(audio, set);
    }),
  )
    .then(() => undefined)
    .catch((error: unknown) => {
      clickLoads.delete(audio);
      throw error;
    });
  clickLoads.set(audio, load);
  return load;
}

function scheduleClick(audio: AudioContext, when: number, kind: ClickKind) {
  const buffer = clickBuffers.get(audio)?.[kind];
  if (!buffer) return;
  const source = audio.createBufferSource();
  const gain = audio.createGain();
  source.buffer = buffer;
  gain.gain.setValueAtTime(CLICKS[kind].gain, when);
  source.connect(gain).connect(audio.destination);
  source.start(when);
}

export type Player = {
  playing: boolean;
  measureSec: number;
  startAt: number;
  start: (events: ClickEvent[], measureSec: number) => void;
  stop: () => void;
  playhead: () => number | null;
};

export function createPlayer(): Player {
  let playing = false;
  let timer = 0;
  let startAt = 0;
  let measureSec = 1;
  let events: ClickEvent[] = [];
  let nextLoop = 0;

  const player: Player = {
    get playing() {
      return playing;
    },
    get measureSec() {
      return measureSec;
    },
    get startAt() {
      return startAt;
    },
    start(nextEvents, nextMeasure) {
      const audio = getAudio();
      player.stop();
      playing = true;
      events = nextEvents;
      measureSec = Math.max(0.05, nextMeasure);
      startAt = audio.currentTime + 0.08;
      nextLoop = 0;
      const pump = () => {
        if (!playing || !context) return;
        const now = context.currentTime;
        const horizon = now + 0.35;
        while (startAt + nextLoop * measureSec < horizon && nextLoop < 100000) {
          const loopStart = startAt + nextLoop * measureSec;
          for (const event of events) {
            const when = loopStart + event.offset;
            if (when >= now) scheduleClick(context, when, event.kind);
          }
          nextLoop += 1;
        }
        timer = window.setTimeout(pump, 50);
      };
      void readyClicks(audio).then(() => {
        if (!playing || context !== audio) return;
        if (audio.currentTime > startAt) startAt = audio.currentTime + 0.05;
        pump();
      });
    },
    stop() {
      playing = false;
      window.clearTimeout(timer);
    },
    playhead() {
      if (!playing || !context) return null;
      const elapsed = context.currentTime - startAt;
      if (elapsed < 0) return 0;
      return elapsed % measureSec;
    },
  };
  return player;
}

export function playMidi(midi: number, delay = 0, seconds = 0.85) {
  const audio = getAudio();
  const when = audio.currentTime + 0.02 + delay;
  referenceUntil = Math.max(referenceUntil, performance.now() + (delay + seconds) * 1000 + 180);
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  const master = audio.createGain();
  master.gain.setValueAtTime(0.0001, when);
  master.gain.exponentialRampToValueAtTime(0.2, when + 0.03);
  master.gain.exponentialRampToValueAtTime(0.0001, when + seconds);
  master.connect(audio.destination);
  [1, 2, 3, 4].forEach((harmonic, index) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency * harmonic;
    gain.gain.value = [0.62, 0.2, 0.09, 0.04][index] ?? 0.04;
    osc.connect(gain).connect(master);
    osc.start(when);
    osc.stop(when + seconds + 0.02);
  });
}

export function playPitchClasses(pcs: number[]) {
  [...new Set(pcs)]
    .sort((a, b) => a - b)
    .forEach((pc, index) => playMidi(60 + pc, index * 0.32, 0.42));
}
