import { useCallback, useEffect, useRef, useState } from "react";
import { chromaFromDb, pitchFromTimeDomain } from "./pitch";
import { referenceBlocking, resumeAudio } from "./engine";
import { describeHz, type HzNote } from "../model/theory";

export type EarStatus = "idle" | "on" | "denied" | "error";

export type HeardEvent = { midi: number; time: number };

export function useEar(active: boolean) {
  const [status, setStatus] = useState<EarStatus>("idle");
  const [live, setLive] = useState<HzNote | null>(null);
  const [bins, setBins] = useState<number[] | null>(null);
  const history = useRef<HeardEvent[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const armed = useRef(false);
  const stopRef = useRef<() => void>(() => undefined);

  const stop = useCallback(() => {
    stopRef.current();
    stopRef.current = () => undefined;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStatus((current) => (current === "denied" || current === "error" ? current : "idle"));
    setLive(null);
    setBins(null);
  }, []);

  const start = useCallback(async () => {
    armed.current = true;
    stop();
    try {
      const audio = await resumeAudio();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      streamRef.current = stream;
      const source = audio.createMediaStreamSource(stream);
      const analyser = audio.createAnalyser();
      analyser.fftSize = 8192;
      analyser.smoothingTimeConstant = 0.55;
      source.connect(analyser);
      const time = new Float32Array(analyser.fftSize);
      const freq = new Float32Array(analyser.frequencyBinCount);
      let frame = 0;
      let lastTick = 0;
      let stableMidi: number | null = null;
      let stableSince = 0;
      let published = "";
      const loop = (stamp: number) => {
        frame = requestAnimationFrame(loop);
        if (stamp - lastTick < 80) return;
        lastTick = stamp;
        if (referenceBlocking()) {
          stableMidi = null;
          return;
        }
        analyser.getFloatTimeDomainData(time);
        analyser.getFloatFrequencyData(freq);
        const heardHz = pitchFromTimeDomain(time.subarray(0, 4096), audio.sampleRate);
        const described = describeHz(heardHz ?? Number.NaN);
        const nextBins = chromaFromDb(freq, audio.sampleRate);
        const audible = nextBins.some((value) => value > 0);
        const now = performance.now();
        if (described?.inTune) {
          if (described.midi !== stableMidi) {
            stableMidi = described.midi;
            stableSince = now;
          } else if (now - stableSince > 250) {
            const previous = history.current[history.current.length - 1];
            if (!previous || previous.midi !== described.midi || now - previous.time > 700) {
              history.current.push({ midi: described.midi, time: now });
              if (history.current.length > 32) history.current.shift();
            }
          }
        } else {
          stableMidi = null;
        }
        const signature = `${described?.name ?? ""}:${described?.cents ?? ""}:${audible ? nextBins.map((value) => value.toFixed(3)).join(",") : ""}`;
        if (signature !== published) {
          published = signature;
          setLive(described);
          setBins(audible ? nextBins : null);
        }
      };
      frame = requestAnimationFrame(loop);
      stopRef.current = () => cancelAnimationFrame(frame);
      setStatus("on");
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      setStatus(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error");
    }
  }, [stop]);

  useEffect(() => {
    if (!active) {
      stop();
      return;
    }
    if (armed.current) void start();
  }, [active, start, stop]);

  useEffect(() => () => stop(), [stop]);

  return { status, live, bins, history, start, stop };
}
