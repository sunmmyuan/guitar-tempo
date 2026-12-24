import { useEffect, useRef, useState } from "react";
import { midiAt, NOTE_NAMES, pitchClass } from "../model/theory";

const TOP = 26;
const LEFT = 36;
const RIGHT = 14;
const BOTTOM = 34;
const STRING_GAP = 36;
const STRINGS = [0, 1, 2, 3, 4, 5];
const MARKS = new Set([3, 5, 7, 9, 12, 15, 17, 19, 21, 24]);
const STRING_NAMES = ["E", "A", "D", "G", "B", "e"];

export type NeckDot = {
  string: number;
  fret: number;
  role: "root" | "scale" | "target" | "ghost";
};

function stringY(index: number): number {
  return TOP + (5 - index) * STRING_GAP;
}

function midY(a: number, b: number): number {
  return (stringY(a) + stringY(b)) / 2;
}

const ROLE = {
  root: { r: 13, fill: "url(#qw-brass)", stroke: "#24180f", ink: "#24180f", weight: 600, size: 12 },
  scale: { r: 10, fill: "#f2ebdd", stroke: "#24180f", ink: "#24180f", weight: 500, size: 9.5 },
  target: { r: 13, fill: "#e4cb9e", stroke: "#24180f", ink: "#24180f", weight: 600, size: 12 },
  ghost: { r: 12, fill: "none", stroke: "#c4a574", ink: "#c4a574", weight: 500, size: 11 },
} as const;

export function Fretboard(props: {
  dots: NeckDot[];
  heard?: { string: number; fret: number }[];
  from?: number;
  to?: number;
  scrollTo?: number;
  onPick?: (string: number, fret: number) => void;
}) {
  const from = Math.max(0, props.from ?? 0);
  const to = Math.min(24, Math.max(props.to ?? from, from));
  const firstWire = from <= 0 ? 0 : from - 1;
  const span = Math.max(1, to - firstWire);
  const fretWidth = span <= 4 ? 70 : 58;
  const width = LEFT + span * fretWidth + RIGHT;
  const height = TOP + 5 * STRING_GAP + BOTTOM;
  const wireX = (index: number) => LEFT + index * fretWidth;
  const cellX = (fret: number) => LEFT + (fret - firstWire - 0.5) * fretWidth;
  const openX = LEFT - 20;
  const stringX = (fret: number) => (fret <= 0 ? openX : cellX(fret));
  const inWindow = (fret: number) => fret >= from && fret <= to;

  const wrapRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const update = () => setMore(node.scrollLeft + node.clientWidth < node.scrollWidth - 2);
    update();
    node.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => {
      node.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [width]);
  useEffect(() => {
    const node = wrapRef.current;
    if (!node || props.scrollTo == null) return;
    const target = props.scrollTo <= 0 ? 0 : cellX(props.scrollTo) - 28;
    node.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
  }, [props.scrollTo]);

  return (
    <div className={more ? "neck-shell has-more" : "neck-shell"}>
      <svg className="neck-rail" width="24" height={height} viewBox={`0 0 24 ${height}`} aria-hidden="true">
        {STRING_NAMES.map((label, index) => (
          <text key={label + index} x="4" y={stringY(index) + 4} fill="rgba(244,239,230,0.72)" fontSize="12" fontWeight="500">
            {label}
          </text>
        ))}
      </svg>
      <div className="neck-wrap" ref={wrapRef}>
      <svg className="neck" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="吉他指板">
        <defs>
          <linearGradient id="qw-rosewood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3b271c" />
            <stop offset="0.45" stopColor="#4d3325" />
            <stop offset="1" stopColor="#36221a" />
          </linearGradient>
          <radialGradient id="qw-brass" cx="0.38" cy="0.32" r="0.75">
            <stop offset="0" stopColor="#f2ddb5" />
            <stop offset="0.55" stopColor="#c4a574" />
            <stop offset="1" stopColor="#96763f" />
          </radialGradient>
          <radialGradient id="qw-inlay" cx="0.4" cy="0.35" r="0.7">
            <stop offset="0" stopColor="#fffaf0" />
            <stop offset="1" stopColor="#d8cdb9" />
          </radialGradient>
          <linearGradient id="qw-sheen" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff3df" stopOpacity="0.09" />
            <stop offset="0.4" stopColor="#fff3df" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect x={LEFT} y={TOP - 14} width={span * fretWidth} height={5 * STRING_GAP + 28} rx="7" fill="url(#qw-rosewood)" stroke="rgba(0,0,0,0.4)" />
        <rect x={LEFT} y={TOP - 14} width={span * fretWidth} height={5 * STRING_GAP + 28} rx="7" fill="url(#qw-sheen)" pointerEvents="none" />

        {from <= 0 && <rect x={LEFT - 4} y={TOP - 14} width="8" height={5 * STRING_GAP + 28} rx="2.5" fill="#f3ecdf" />}

        {Array.from({ length: span + 1 }, (_, index) => {
          const fret = firstWire + index;
          const x = wireX(index);
          return (
            <line
              key={`w${fret}`}
              x1={x}
              x2={x}
              y1={TOP - 12}
              y2={TOP + 5 * STRING_GAP + 12}
              stroke="#cbc2b2"
              strokeWidth={fret % 12 === 0 ? 2.6 : 1.5}
            />
          );
        })}

        {STRINGS.map((string) => (
          <g key={string}>
            <line x1={from <= 0 ? openX - 18 : LEFT - 2} x2={LEFT + span * fretWidth} y1={stringY(string) + 1.2} y2={stringY(string) + 1.2} stroke="#1c120c" strokeWidth={2.4 - string * 0.2} opacity="0.55" />
            <line x1={from <= 0 ? openX - 18 : LEFT - 2} x2={LEFT + span * fretWidth} y1={stringY(string)} y2={stringY(string)} stroke="#efe7d6" strokeWidth={2.2 - string * 0.22} strokeLinecap="round" />
          </g>
        ))}

        {Array.from({ length: to - from + 1 }, (_, index) => from + index).filter((fret) => MARKS.has(fret)).map((fret) => (
          <g key={`mark${fret}`}>
            <circle cx={cellX(fret)} cy={midY(2, 3)} r="3.2" fill="url(#qw-inlay)" opacity="0.42" />
            {fret % 12 === 0 && <circle cx={cellX(fret)} cy={midY(3, 4)} r="3.2" fill="url(#qw-inlay)" opacity="0.42" />}
          </g>
        ))}

        {Array.from({ length: to - Math.max(1, from) + 1 }, (_, index) => Math.max(1, from) + index).map((fret) => (
          <text
            key={`n${fret}`}
            x={cellX(fret)}
            y={height - 10}
            textAnchor="middle"
            fill={MARKS.has(fret) ? "rgba(244,239,230,0.78)" : "rgba(244,239,230,0.4)"}
            fontSize="10.5"
          >
            {fret}
          </text>
        ))}

        {props.dots.filter((dot) => inWindow(dot.fret)).map((dot, index) => {
          const style = ROLE[dot.role];
          const x = stringX(dot.fret);
          const y = stringY(dot.string);
          const label = NOTE_NAMES[pitchClass(midiAt(dot.string, dot.fret))];
          return (
            <g key={`${dot.role}-${dot.string}-${dot.fret}-${index}`}>
              <circle
                cx={x}
                cy={y}
                r={style.r}
                fill={style.fill}
                stroke={style.stroke}
                strokeWidth={dot.role === "ghost" ? 1.7 : 1.3}
                strokeDasharray={dot.role === "ghost" ? "4 3" : undefined}
              />
              <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fill={style.ink} fontSize={style.size} fontWeight={style.weight}>
                {label}
              </text>
            </g>
          );
        })}

        {props.heard?.filter((dot) => inWindow(dot.fret)).map((dot, index) => (
          <g key={`h${index}-${dot.string}-${dot.fret}`}>
            <circle cx={stringX(dot.fret)} cy={stringY(dot.string)} r="19" fill="none" stroke="#8eaa86" strokeWidth="1.4" opacity="0.28" />
            <circle cx={stringX(dot.fret)} cy={stringY(dot.string)} r="15.5" fill="none" stroke="#8eaa86" strokeWidth="2.2" />
          </g>
        ))}

        {props.onPick && STRINGS.flatMap((string) => (
          Array.from({ length: to - from + 1 }, (_, index) => from + index).map((fret) => (
            <rect
              key={`hit-${string}-${fret}`}
              x={fret <= 0 ? openX - 16 : cellX(fret) - (fretWidth - 8) / 2}
              y={stringY(string) - (STRING_GAP - 4) / 2}
              width={fret <= 0 ? 32 : fretWidth - 8}
              height={STRING_GAP - 4}
              fill="transparent"
              style={{ cursor: "pointer" }}
              onClick={() => props.onPick?.(string, fret)}
            />
          ))
        ))}

      </svg>
      </div>
    </div>
  );
}

export function ChordCard(props: {
  name: string;
  frets: (number | null)[];
  fingers?: (number | null)[];
  barre?: { fret: number; from: number; to: number };
}) {
  const hasOpen = props.frets.some((fret) => fret === 0);
  const sounded = props.frets.filter((fret): fret is number => fret != null && fret > 0);
  const start = sounded.length && !hasOpen && Math.min(...sounded) > 1 ? Math.min(...sounded) : 1;
  const rows = 5;
  return (
    <svg className="diagram" viewBox="0 0 160 210" role="img" aria-label={`${props.name} 和弦`}>
      <defs>
        <linearGradient id="qw-chord-board" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b271c" />
          <stop offset="0.5" stopColor="#4d3325" />
          <stop offset="1" stopColor="#36221a" />
        </linearGradient>
      </defs>
      <text x="80" y="18" textAnchor="middle" fill="#f4efe6" fontSize="16">
        {props.name}
        {start > 1 ? `  ${start}品` : ""}
      </text>
      {props.frets.map((fret, string) => {
        const label = fret == null ? "×" : fret === 0 ? "○" : "";
        return (
          <text key={string} x={22 + string * 22} y="42" textAnchor="middle" fill="#e4cb9e" fontSize="14">
            {label}
          </text>
        );
      })}
      <rect x="18" y="52" width="132" height="140" rx="6" fill="url(#qw-chord-board)" stroke="rgba(0,0,0,0.35)" />
      {start === 1 && <rect x="18" y="52" width="132" height="6" fill="#f3ecdf" />}
      {Array.from({ length: rows + 1 }, (_, index) => (
        <line key={index} x1="18" x2="150" y1={52 + index * 28} y2={52 + index * 28} stroke="#cbc2b2" strokeWidth="1.3" />
      ))}
      {STRINGS.map((string) => (
        <line key={string} x1={22 + string * 22} x2={22 + string * 22} y1="52" y2="192" stroke="#efe7d6" strokeWidth={2.1 - string * 0.2} />
      ))}
      {Array.from({ length: rows }, (_, row) => (
        <text key={`f${row}`} x="14" y={70 + row * 28} textAnchor="end" fill="rgba(244,239,230,0.5)" fontSize="9">
          {start + row}
        </text>
      ))}
      {props.barre && (() => {
        const row = props.barre!.fret - start;
        if (row < 0 || row >= rows) return null;
        const left = 22 + props.barre!.from * 22;
        const right = 22 + props.barre!.to * 22;
        const y = 66 + row * 28;
        return (
          <g>
            <rect x={left - 7} y={y - 7} width={right - left + 14} height="14" rx="7" fill="#c4a574" />
            <text x={left} y={y + 3.5} textAnchor="middle" fill="#24180f" fontSize="9" fontWeight="600">1</text>
          </g>
        );
      })()}
      {props.frets.map((fret, string) => {
        if (fret == null || fret === 0 || fret < start || fret >= start + rows) return null;
        if (props.barre && fret === props.barre.fret && string >= props.barre.from && string <= props.barre.to) return null;
        const row = fret - start;
        const finger = props.fingers?.[string];
        return (
          <g key={string}>
            <circle cx={22 + string * 22} cy={66 + row * 28} r="7" fill="#c4a574" />
            {finger != null && finger > 0 && (
              <text x={22 + string * 22} y={69 + row * 28} textAnchor="middle" fill="#24180f" fontSize="9" fontWeight="600">
                {finger}
              </text>
            )}
          </g>
        );
      })}
      {["E", "A", "D", "G", "B", "e"].map((name, string) => (
        <text key={`s${name}${string}`} x={22 + string * 22} y="205" textAnchor="middle" fill="rgba(244,239,230,0.45)" fontSize="9">
          {name}
        </text>
      ))}
    </svg>
  );
}

export function StringLane(props: { label: string; from: number; to: number; done?: boolean }) {
  const lo = Math.min(props.from, props.to);
  const hi = Math.max(props.from, props.to);
  const start = Math.max(0, lo - 1);
  const end = Math.min(24, hi + 1);
  const count = end - start + 1;
  const width = 28 + count * 36;
  const xAt = (fret: number) => 22 + (fret - start) * 36;
  return (
    <svg className="lane" viewBox={`0 0 ${width} 72`} role="img" aria-label={`${props.label}弦 ${props.from} 到 ${props.to}`}>
      <text x="4" y="14" fill="#f4efe6" fontSize="12">{props.label}</text>
      <line x1="22" x2={width - 10} y1="22" y2="22" stroke="#eadfce" strokeWidth="2" strokeLinecap="round" />
      {Array.from({ length: count }, (_, index) => start + index).map((fret) => (
        <text key={fret} x={xAt(fret)} y="48" textAnchor="middle" fill="#f4efe6" fontSize="11" opacity="0.7">{fret}</text>
      ))}
      <circle cx={xAt(props.from)} cy="22" r="8" fill={props.done ? "#8eaa86" : "#c4a574"} />
      <circle cx={xAt(props.to)} cy="22" r="8" fill="none" stroke={props.done ? "#8eaa86" : "#e4cb9e"} strokeWidth="2" />
    </svg>
  );
}
