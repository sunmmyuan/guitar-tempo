const MIN_HZ = 70;
const MAX_HZ = 1400;

export function pitchFromTimeDomain(samples: Float32Array, sampleRate: number): number | null {
  let energy = 0;
  for (let index = 0; index < samples.length; index += 2) energy += samples[index] * samples[index];
  const rms = Math.sqrt(energy / (samples.length / 2));
  if (rms < 0.012) return null;

  const factor = Math.max(1, Math.round(sampleRate / 16000));
  const rate = sampleRate / factor;
  const length = Math.floor(samples.length / factor);
  const buffer = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    let sum = 0;
    const start = index * factor;
    for (let offset = 0; offset < factor; offset += 1) sum += samples[start + offset] ?? 0;
    buffer[index] = sum / factor;
  }

  const minLag = Math.max(2, Math.floor(rate / MAX_HZ));
  const maxLag = Math.min(length - 2, Math.floor(rate / MIN_HZ));
  if (maxLag <= minLag) return null;

  const difference = new Float32Array(maxLag + 1);
  for (let lag = 1; lag <= maxLag; lag += 1) {
    let sum = 0;
    const span = length - lag;
    for (let index = 0; index < span; index += 1) {
      const delta = buffer[index] - buffer[index + lag];
      sum += delta * delta;
    }
    difference[lag] = sum;
  }

  const normalized = new Float32Array(maxLag + 1);
  normalized[0] = 1;
  let running = 0;
  for (let lag = 1; lag <= maxLag; lag += 1) {
    running += difference[lag];
    normalized[lag] = running === 0 ? 1 : (difference[lag] * lag) / running;
  }

  const threshold = 0.18;
  let lag = minLag;
  let found = false;
  for (; lag <= maxLag; lag += 1) {
    if (normalized[lag] < threshold) {
      while (lag + 1 <= maxLag && normalized[lag + 1] < normalized[lag]) lag += 1;
      found = true;
      break;
    }
  }
  if (!found || normalized[lag] > 0.22) return null;

  const previous = normalized[lag - 1] ?? normalized[lag];
  const current = normalized[lag];
  const next = normalized[lag + 1] ?? normalized[lag];
  const denominator = previous + next - 2 * current;
  const refined = denominator === 0 ? lag : lag + (previous - next) / (2 * denominator);
  const hz = rate / refined;
  if (hz < MIN_HZ || hz > MAX_HZ) return null;
  return hz;
}

export function chromaFromDb(decibels: Float32Array, sampleRate: number): number[] {
  const bins = new Array<number>(12).fill(0);
  const fftSize = decibels.length * 2;
  let loud = -120;
  for (let index = 2; index < decibels.length; index += 1) loud = Math.max(loud, decibels[index]);
  if (loud < -55) return bins;

  const dbAt = (frequency: number) => {
    const exact = (frequency * fftSize) / sampleRate;
    const bin = Math.round(exact);
    if (bin < 1 || bin >= decibels.length) return -120;
    const centerMidi = 69 + 12 * Math.log2(((bin * sampleRate) / fftSize) / 440);
    const targetMidi = 69 + 12 * Math.log2(frequency / 440);
    if (Math.abs(centerMidi - targetMidi) > 0.55) return -120;
    return decibels[bin];
  };

  const salience: { midi: number; score: number; fundamental: number }[] = [];
  for (let midi = 40; midi <= 84; midi += 1) {
    const frequency = 440 * 2 ** ((midi - 69) / 12);
    const weights = [1, 0.65, 0.4, 0.25, 0.16];
    const parts = [1, 2, 3, 4, 5].map((ratio, index) => {
      const db = dbAt(frequency * ratio);
      if (db < loud - 46) return 0;
      return weights[index] * 10 ** (db / 20);
    });
    salience.push({
      midi,
      fundamental: parts[0],
      score: parts.reduce((sum, value) => sum + value, 0),
    });
  }
  salience.sort((a, b) => b.score - a.score);
  const best = salience[0]?.score ?? 0;
  if (best <= 0) return bins;

  const chosen: number[] = [];
  for (const candidate of salience) {
    if (candidate.score < best * 0.38 || candidate.fundamental < candidate.score * 0.28) continue;
    const frequency = 440 * 2 ** ((candidate.midi - 69) / 12);
    const harmonicOfChosen = chosen.some((midi) => {
      const lower = 440 * 2 ** ((midi - 69) / 12);
      const ratio = frequency / lower;
      return [2, 3, 4, 5].some((harmonic) => Math.abs(ratio - harmonic) < 0.035);
    });
    if (harmonicOfChosen) continue;
    chosen.push(candidate.midi);
    if (chosen.length === 6) break;
  }
  for (const midi of chosen) bins[((midi % 12) + 12) % 12] += 1;
  return bins;
}
