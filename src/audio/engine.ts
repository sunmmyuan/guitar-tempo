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

const TICK: Record<ClickKind, number> = { accent: 1760, normal: 1318, soft: 988 };
const BODY: Record<ClickKind, number> = { accent: 880, normal: 659, soft: 494 };
const TICK_GAIN: Record<ClickKind, number> = { accent: 0.36, normal: 0.28, soft: 0.2 };
const BODY_GAIN: Record<ClickKind, number> = { accent: 0.09, normal: 0.07, soft: 0.05 };

let noiseBuffer: AudioBuffer | null = null;
let noiseOwner: AudioContext | null = null;

function clickNoise(audio: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseOwner === audio) return noiseBuffer;
  const length = Math.floor(audio.sampleRate * 0.02);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) {
    const envelope = 1 - index / length;
    data[index] = (Math.random() * 2 - 1) * envelope * envelope;
  }
  noiseBuffer = buffer;
  noiseOwner = audio;
  return buffer;
}

function scheduleClick(audio: AudioContext, when: number, kind: ClickKind, duration: number) {
  const hold = Math.min(0.42, Math.max(0.045, duration * 0.85));

  const tick = audio.createOscillator();
  const tickGain = audio.createGain();
  tick.type = "sine";
  tick.frequency.setValueAtTime(TICK[kind], when);
  tickGain.gain.setValueAtTime(0.0001, when);
  tickGain.gain.exponentialRampToValueAtTime(TICK_GAIN[kind], when + 0.002);
  tickGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.036);
  tick.connect(tickGain).connect(audio.destination);
  tick.start(when);
  tick.stop(when + 0.05);

  const noise = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const noiseGain = audio.createGain();
  noise.buffer = clickNoise(audio);
  filter.type = "highpass";
  filter.frequency.setValueAtTime(2400, when);
  noiseGain.gain.setValueAtTime(kind === "soft" ? 0.1 : kind === "normal" ? 0.18 : 0.26, when);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.014);
  noise.connect(filter).connect(noiseGain).connect(audio.destination);
  noise.start(when);
  noise.stop(when + 0.02);

  const body = audio.createOscillator();
  const bodyGain = audio.createGain();
  const settle = Math.max(when + 0.012, when + hold - 0.03);
  body.type = "sine";
  body.frequency.setValueAtTime(BODY[kind], when);
  bodyGain.gain.setValueAtTime(0.0001, when);
  bodyGain.gain.exponentialRampToValueAtTime(BODY_GAIN[kind], when + 0.008);
  bodyGain.gain.setValueAtTime(BODY_GAIN[kind] * 0.72, settle);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, when + hold);
  body.connect(bodyGain).connect(audio.destination);
  body.start(when);
  body.stop(when + hold + 0.02);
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
            if (when >= now) scheduleClick(context, when, event.kind, event.duration);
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
