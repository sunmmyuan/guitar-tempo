import type { ClickEvent, ClickKind } from "../model/rhythm";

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

// Dry woodblock, the click commercial metronomes use. A stick attack plus two
// inharmonic partials, finished within a few dozen milliseconds. The knock sits
// above the guitar instead of holding a tone inside the same range.
const KNOCK: Record<ClickKind, { bar: number; level: number; ring: number }> = {
  accent: { bar: 1180, level: 0.86, ring: 0.032 },
  normal: { bar: 910, level: 0.7, ring: 0.024 },
  soft: { bar: 760, level: 0.52, ring: 0.018 },
};

let noiseBuffer: AudioBuffer | null = null;
let noiseOwner: AudioContext | null = null;

function clickNoise(audio: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseOwner === audio) return noiseBuffer;
  const length = Math.floor(audio.sampleRate * 0.03);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
  noiseBuffer = buffer;
  noiseOwner = audio;
  return buffer;
}

function knockTone(
  audio: AudioContext,
  when: number,
  master: GainNode,
  frequency: number,
  peak: number,
  decay: number,
  strike?: number,
) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(strike ?? frequency, when);
  if (strike) osc.frequency.exponentialRampToValueAtTime(frequency, when + 0.007);
  gain.gain.setValueAtTime(peak, when);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + decay);
  osc.connect(gain).connect(master);
  osc.start(when);
  osc.stop(when + decay + 0.02);
}

function scheduleClick(audio: AudioContext, when: number, kind: ClickKind) {
  const { bar, level, ring } = KNOCK[kind];
  const master = audio.createGain();
  master.gain.setValueAtTime(level, when);
  master.connect(audio.destination);

  const noise = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const noiseGain = audio.createGain();
  noise.buffer = clickNoise(audio);
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(3800, when);
  filter.Q.setValueAtTime(0.8, when);
  noiseGain.gain.setValueAtTime(0.48, when);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.007);
  noise.connect(filter).connect(noiseGain).connect(master);
  noise.start(when);
  noise.stop(when + 0.012);

  knockTone(audio, when, master, bar, 0.16, ring, bar * 1.55);
  knockTone(audio, when, master, bar * 2.53, 0.28, ring * 0.62);
  knockTone(audio, when, master, Math.max(3200, bar * 4.1), 0.08, 0.01);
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
      pump();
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
