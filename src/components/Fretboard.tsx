const TOP = 18;
const LEFT = 44;
const GAP_Y = 24;
const GAP_X = 32;
const STRINGS = [0, 1, 2, 3, 4, 5];
const MARKS = new Set([3, 5, 7, 9, 12, 15, 17, 19, 21, 24]);
const STRING_NAMES = ["E", "A", "D", "G", "B", "e"];

export type NeckDot = {
  string: number;
  fret: number;
  role: "root" | "scale" | "target" | "ghost";
};

function stringY(index: number): number {
  return TOP + (5 - index) * GAP_Y;
}

export function Fretboard(props: {
  dots: NeckDot[];
  heard?: { string: number; fret: number }[];
  from?: number;
  to?: number;
  onPick?: (string: number, fret: number) => void;
}) {
  const from = Math.max(0, props.from ?? 0);
  const to = Math.min(24, Math.max(props.to ?? from, from));
  const firstWire = from <= 0 ? 0 : from - 1;
  const span = Math.max(1, to - firstWire);
  const width = LEFT + span * GAP_X + 18;
  const height = TOP + 5 * GAP_Y + 22;
  const dotX = (fret: number) => (fret <= 0 ? LEFT - 12 : LEFT + (fret - 1 - firstWire) * GAP_X + GAP_X / 2);
  const inWindow = (fret: number) => fret >= from && fret <= to;
  return (
    <div className="neck-wrap">
      <svg className="neck" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="吉他指板">
        <defs>
          <linearGradient id="qw-rosewood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3b271c" />
            <stop offset="0.45" stopColor="#4d3325" />
            <stop offset="1" stopColor="#36221a" />
          </linearGradient>
          <linearGradient id="qw-wire" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#b7b0a2" />
            <stop offset="0.5" stopColor="#f2ecdf" />
            <stop offset="1" stopColor="#b7b0a2" />
          </linearGradient>
          <linearGradient id="qw-string" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f7f0e0" />
            <stop offset="0.5" stopColor="#d6cdba" />
            <stop offset="1" stopColor="#b9b09d" />
          </linearGradient>
          <radialGradient id="qw-inlay" cx="0.4" cy="0.35" r="0.7">
            <stop offset="0" stopColor="#fffaf0" />
            <stop offset="1" stopColor="#d8cdb9" />
          </radialGradient>
        </defs>
        <rect x={LEFT} y={TOP - 8} width={span * GAP_X} height={5 * GAP_Y + 16} rx="8" fill="url(#qw-rosewood)" stroke="rgba(0,0,0,0.35)" />
        {from <= 0 && <rect x={LEFT - 3} y={TOP - 8} width="6" height={5 * GAP_Y + 16} rx="2" fill="#f3ecdf" />}
        {Array.from({ length: span + 1 }, (_, index) => {
          const fret = firstWire + index;
          const x = LEFT + index * GAP_X;
          return <line key={fret} x1={x} x2={x} y1={TOP - 6} y2={TOP + 5 * GAP_Y + 6} stroke="url(#qw-wire)" strokeWidth={fret % 12 === 0 ? 2.4 : 1.2} />;
        })}
        {STRINGS.map((string) => (
          <line key={string} x1={LEFT} x2={LEFT + span * GAP_X} y1={stringY(string)} y2={stringY(string)} stroke="url(#qw-string)" strokeWidth={2.2 - string * 0.22} strokeLinecap="round" />
        ))}
        {Array.from({ length: to - from + 1 }, (_, index) => from + index).map((fret) => (
          MARKS.has(fret) ? <circle key={fret} cx={dotX(fret)} cy={(stringY(2) + stringY(3)) / 2} r="3.4" fill="url(#qw-inlay)" opacity="0.5" /> : null
        ))}
        {STRING_NAMES.map((label, index) => (
          <text key={label + index} x="4" y={stringY(index) + 4} fill="#f4efe6" fontSize="11">{label}</text>
        ))}
        {Array.from({ length: to - from + 1 }, (_, index) => from + index).map((fret) => (
          MARKS.has(fret) ? (
            <text key={`n${fret}`} x={dotX(fret)} y={height - 3} textAnchor="middle" fill="#f4efe6" fontSize="10" opacity="0.55">{fret}</text>
          ) : null
        ))}
        {props.dots.filter((dot) => inWindow(dot.fret)).map((dot, index) => (
          <circle
            key={`${dot.role}-${dot.string}-${dot.fret}-${index}`}
            cx={dotX(dot.fret)}
            cy={stringY(dot.string)}
            r={dot.role === "root" ? 8 : 6}
            fill={dot.role === "root" ? "#c4a574" : dot.role === "target" ? "#e4cb9e" : dot.role === "ghost" ? "transparent" : "#f4efe6"}
            stroke={dot.role === "ghost" ? "#c4a574" : "#24180f"}
            strokeWidth={dot.role === "ghost" ? 1.6 : 1}
          />
        ))}
        {props.heard?.filter((dot) => inWindow(dot.fret)).map((dot, index) => (
          <circle key={`h${index}-${dot.string}-${dot.fret}`} cx={dotX(dot.fret)} cy={stringY(dot.string)} r="10" fill="none" stroke="#8eaa86" strokeWidth="2" />
        ))}
        {props.onPick && STRINGS.flatMap((string) => (
          Array.from({ length: to - from + 1 }, (_, index) => from + index).map((fret) => (
            <rect
              key={`hit-${string}-${fret}`}
              x={dotX(fret) - 14}
              y={stringY(string) - 12}
              width="28"
              height="24"
              fill="transparent"
              style={{ cursor: "pointer" }}
              onClick={() => props.onPick?.(string, fret)}
            />
          ))
        ))}
      </svg>
    </div>
  );
}

export function ChordCard(props: { name: string; frets: (number | null)[] }) {
  const sounded = props.frets.filter((fret): fret is number => fret != null && fret > 0);
  const start = sounded.length && Math.min(...sounded) > 1 ? Math.min(...sounded) : 1;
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
        <line key={index} x1="18" x2="150" y1={52 + index * 28} y2={52 + index * 28} stroke="#d9d3c8" strokeWidth="1.2" />
      ))}
      {STRINGS.map((string) => (
        <line key={string} x1={22 + string * 22} x2={22 + string * 22} y1="52" y2="192" stroke="#eadfce" strokeWidth={2.1 - string * 0.2} />
      ))}
      {props.frets.map((fret, string) => {
        if (fret == null || fret === 0 || fret < start || fret >= start + rows) return null;
        const row = fret - start;
        return <circle key={string} cx={22 + string * 22} cy={66 + row * 28} r="7" fill="#c4a574" />;
      })}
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
