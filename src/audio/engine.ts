import type { ClickEvent, ClickKind } from "../model/rhythm";
import accentUrl from "../assets/clicks/click-accent.wav";
import normalUrl from "../assets/clicks/click-normal.wav";

let context: AudioContext | null = null;
let output: GainNode | null = null;
let referenceUntil = 0;
let volume = 0.9;
let muted = false;

export function getAudio(): AudioContext {
  if (!context) {
    context = new AudioContext();
    output = context.createGain();
    output.gain.value = muted ? 0 : volume;
    output.connect(context.destination);
  }
  return context;
}

/** Volume 0–1 for all app sound (metronome clicks and reference tones). */
export function setOutput(nextVolume: number, nextMuted: boolean) {
  volume = Math.min(1, Math.max(0, nextVolume));
  muted = nextMuted;
  if (output && context) output.gain.setValueAtTime(muted ? 0 : volume, context.currentTime);
}

function outputNode(audio: AudioContext): AudioNode {
  getAudio();
  return output ?? audio.destination;
}

export async function resumeAudio(): Promise<AudioContext> {
  const audio = getAudio();
  if (audio.state !== "running") await audio.resume();
  return audio;
}

export function referenceBlocking(): boolean {
  return performance.now() < referenceUntil;
}

// CC0 metronome pulse pair by unfa on Freesound:
// "Metronome 2kHz (strong pulse)" (243748) and "Metronome 1kHz (weak pulse)" (243749).
const CLICKS: Record<ClickKind, { url: string; gain: number }> = {
  accent: { url: accentUrl, gain: 0.95 },
  normal: { url: normalUrl, gain: 0.72 },
  soft: { url: normalUrl, gain: 0.35 },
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

function scheduleClick(audio: AudioContext, when: number, kind: ClickKind): AudioBufferSourceNode | null {
  const buffer = clickBuffers.get(audio)?.[kind];
  if (!buffer) return null;
  const source = audio.createBufferSource();
  const gain = audio.createGain();
  source.buffer = buffer;
  gain.gain.setValueAtTime(CLICKS[kind].gain, when);
  source.connect(gain).connect(outputNode(audio));
  source.start(when);
  return source;
}

export type ToneEvent = {
  offset: number;
  midi: number;
  duration: number;
  /** Relative level; 1 is a normal single note. */
  gain?: number;
};

export type Player = {
  playing: boolean;
  measureSec: number;
  /** Audio-clock time when the first musical measure begins (count-in comes before it). */
  musicStart: number;
  start: (
    events: ClickEvent[],
    measureSec: number,
    countIn?: ClickEvent[],
    countInSec?: number,
    tones?: ToneEvent[],
    once?: boolean,
    onEnded?: () => void,
  ) => void;
  stop: () => void;
  playhead: () => number | null;
};

function scheduleTone(
  audio: AudioContext,
  when: number,
  midi: number,
  seconds: number,
  register: Set<OscillatorNode>,
  level = 1,
) {
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  // Never hold past the written length: a following rest must start from silence.
  const hold = Math.max(0.03, seconds);
  const peak = Math.max(0.0002, 0.2 * level);
  const attack = Math.min(0.015, hold * 0.35);
  const voice = audio.createGain();
  voice.gain.setValueAtTime(0.0001, when);
  voice.gain.exponentialRampToValueAtTime(peak, when + attack);
  voice.gain.exponentialRampToValueAtTime(0.0001, when + hold);
  voice.connect(outputNode(audio));
  [1, 2, 3].forEach((harmonic, index) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency * harmonic;
    gain.gain.value = [0.7, 0.2, 0.08][index] ?? 0.05;
    osc.connect(gain).connect(voice);
    osc.start(when);
    osc.stop(when + hold + 0.002);
    register.add(osc);
    osc.onended = () => register.delete(osc);
  });
}

export function createPlayer(): Player {
  let playing = false;
  let timer = 0;
  let startAt = 0;
  let musicStart = 0;
  let measureSec = 1;
  let events: ClickEvent[] = [];
  let tones: ToneEvent[] = [];
  let intro: ClickEvent[] = [];
  let nextLoop = 0;
  let generation = 0;
  let endTimer = 0;
  const live = new Set<AudioBufferSourceNode>();
  const liveTones = new Set<OscillatorNode>();

  const player: Player = {
    get playing() {
      return playing;
    },
    get measureSec() {
      return measureSec;
    },
    get musicStart() {
      return musicStart;
    },
    start(nextEvents, nextMeasure, countIn = [], countInSec = nextMeasure, nextTones = [], once = false, onEnded) {
      const audio = getAudio();
      player.stop();
      generation += 1;
      const gen = generation;
      playing = true;
      events = nextEvents;
      tones = nextTones;
      intro = countIn;
      measureSec = Math.max(0.05, nextMeasure);
      startAt = audio.currentTime + 0.08;
      musicStart = startAt + (intro.length ? Math.max(0.05, countInSec) : 0);
      nextLoop = 0;
      let introDone = intro.length === 0;
      const pump = () => {
        if (!playing || !context || generation !== gen) return;
        const now = context.currentTime;
        const horizon = now + 0.35;
        if (!introDone) {
          introDone = true;
          for (const event of intro) {
            const when = startAt + event.offset;
            if (when < now) continue;
            const source = scheduleClick(context, when, event.kind);
            if (!source) continue;
            live.add(source);
            source.onended = () => live.delete(source);
          }
        }
        while (musicStart + nextLoop * measureSec < horizon && nextLoop < 100000) {
          const loopStart = musicStart + nextLoop * measureSec;
          for (const event of events) {
            const when = loopStart + event.offset;
            if (when < now) continue;
            const source = scheduleClick(context, when, event.kind);
            if (!source) continue;
            live.add(source);
            source.onended = () => live.delete(source);
          }
          for (const tone of tones) {
            const when = loopStart + tone.offset;
            if (when < now) continue;
            scheduleTone(context, when, tone.midi, tone.duration, liveTones, tone.gain ?? 1);
          }
          nextLoop += 1;
        }
        timer = window.setTimeout(pump, 50);
      };
      void readyClicks(audio).then(() => {
        if (!playing || context !== audio || generation !== gen) return;
        if (audio.currentTime > startAt) {
          const shift = audio.currentTime + 0.05 - startAt;
          startAt += shift;
          musicStart += shift;
        }
        if (once) {
          const delay = Math.max(0, (musicStart - audio.currentTime + measureSec) * 1000 + 80);
          endTimer = window.setTimeout(() => {
            if (!playing || generation !== gen) return;
            player.stop();
            onEnded?.();
          }, delay);
        }
        pump();
      });
    },
    stop() {
      playing = false;
      generation += 1;
      window.clearTimeout(timer);
      window.clearTimeout(endTimer);
      for (const source of live) {
        source.onended = null;
        try {
          source.stop();
        } catch {
          // already stopped
        }
      }
      live.clear();
      for (const osc of liveTones) {
        osc.onended = null;
        try {
          osc.stop();
        } catch {
          // already stopped
        }
      }
      liveTones.clear();
    },
    playhead() {
      if (!playing || !context) return null;
      const elapsed = context.currentTime - musicStart;
      if (elapsed < 0) return null;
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
  const voice = audio.createGain();
  voice.gain.setValueAtTime(0.0001, when);
  voice.gain.exponentialRampToValueAtTime(0.2, when + 0.03);
  voice.gain.exponentialRampToValueAtTime(0.0001, when + seconds);
  voice.connect(outputNode(audio));
  [1, 2, 3, 4].forEach((harmonic, index) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency * harmonic;
    gain.gain.value = [0.62, 0.2, 0.09, 0.04][index] ?? 0.04;
    osc.connect(gain).connect(voice);
    osc.start(when);
    osc.stop(when + seconds + 0.02);
  });
}

export function playPitchClasses(pcs: number[]) {
  [...new Set(pcs)]
    .sort((a, b) => a - b)
    .forEach((pc, index) => playMidi(60 + pc, index * 0.32, 0.42));
}

/** Strum a chord low-to-high. All strings stop together at the end. */
export function playStrum(midis: number[], options: { delay?: number; step?: number; seconds?: number; gain?: number } = {}) {
  if (!midis.length) return;
  const { delay = 0, step = 0.03, seconds = 1.4, gain = 0.55 } = options;
  const audio = getAudio();
  const when = audio.currentTime + 0.03 + delay;
  const end = when + Math.max(seconds, 0.1);
  referenceUntil = Math.max(referenceUntil, performance.now() + (delay + seconds) * 1000 + 180);
  const register = new Set<OscillatorNode>();
  midis.forEach((midi, index) => {
    const start = when + index * step;
    if (start >= end) return;
    scheduleTone(audio, start, midi, end - start, register, gain);
  });
}
