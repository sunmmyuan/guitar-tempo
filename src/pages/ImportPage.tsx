import { useEffect, useRef, useState } from "react";
import * as alphaTab from "@coderline/alphatab";

const ACCEPT = ".gp,.gp3,.gp4,.gp5,.gpx,.musicxml,.xml,.mxl,.abc,.cap,.capx";
const KNOWN = [".gp", ".gp3", ".gp4", ".gp5", ".gpx", ".musicxml", ".xml", ".mxl", ".abc", ".cap", ".capx"];
const PENDING: Record<string, string> = {
  ".mid": "MIDI 没有谱面信息，下一步会转换成单声部乐谱导入。",
  ".midi": "MIDI 没有谱面信息，下一步会转换成单声部乐谱导入。",
  ".txt": "文本 TAB 会解析成单声部乐谱，下一步接入。",
  ".pdf": "PDF 只能读取带文本层的 TAB；扫描版需要服务器 OCR，暂不支持。",
  ".json": "琴房 JSON 的导入会放到乐谱页的备份/恢复里，下一步接入。",
};

function timeText(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function ImportPage() {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<alphaTab.AlphaTabApi | null>(null);
  const [ready, setReady] = useState(false);
  const [file, setFile] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState({ current: 0, end: 0 });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const fontUrl = new URL("alphatab/Bravura.woff2", document.baseURI).href;
    const soundFontUrl = new URL("alphatab/sonivox.sf2", document.baseURI).href;
    const settings = {
      core: {
        useWorkers: false,
        smuflFontSources: new Map<alphaTab.FontFileFormat, string>([[alphaTab.FontFileFormat.Woff2, fontUrl]]),
      },
      display: {
        layoutMode: alphaTab.LayoutMode.Horizontal,
        scale: 1.25,
        stretchForce: 1,
        staveProfile: alphaTab.StaveProfile.ScoreTab,
      },
      player: {
        playerMode: alphaTab.PlayerMode.EnabledAutomatic,
        soundFont: soundFontUrl,
        outputMode: alphaTab.PlayerOutputMode.WebAudioScriptProcessor,
        scrollElement: host,
      },
    } as unknown as alphaTab.Settings;

    const api = new alphaTab.AlphaTabApi(host, settings);
    apiRef.current = api;
    api.scoreLoaded.on((score) => {
      setLoaded(true);
      setLoading(false);
      setError(null);
      setTitle(score.title || null);
      setPosition({ current: 0, end: 0 });
    });
    api.error.on((err) => {
      setLoading(false);
      setError(err?.message || "这个文件没能解析出来。");
    });
    api.playerStateChanged.on((args) => {
      setPlaying(args.state === 1);
    });
    api.playerPositionChanged.on((args) => {
      setPosition({ current: args.currentTime, end: args.endTime });
    });
    setReady(true);
    return () => {
      setReady(false);
      api.destroy();
      apiRef.current = null;
    };
  }, []);

  async function pick(input: HTMLInputElement) {
    const selected = input.files?.[0];
    input.value = "";
    if (!selected) return;
    const dot = selected.name.lastIndexOf(".");
    const ext = dot >= 0 ? selected.name.slice(dot).toLowerCase() : "";
    setFile(selected.name);
    setTitle(null);
    setError(null);
    setLoaded(false);
    setPlaying(false);
    setPosition({ current: 0, end: 0 });
    if (PENDING[ext]) {
      setLoading(false);
      setError(PENDING[ext]);
      return;
    }
    if (!KNOWN.includes(ext)) {
      setLoading(false);
      setError("不认识这个扩展名。原样查看目前支持 Guitar Pro、MusicXML 和 ABC。");
      return;
    }
    const api = apiRef.current;
    if (!api) return;
    setLoading(true);
    try {
      const data = await selected.arrayBuffer();
      if (!api.load(data)) {
        setLoading(false);
        setError("没有认出这个文件的格式。");
      }
    } catch (err) {
      setLoading(false);
      setError(err instanceof Error ? err.message : "文件读取失败。");
    }
  }

  const percent = position.end > 0 ? Math.min(100, Math.max(0, (position.current / position.end) * 100)) : 0;

  return (
    <section className="sheet import-page">
      <div className="import-intro">
        <p className="hint">
          原样查看与播放 Guitar Pro（.gp3/.gp4/.gp5/.gpx/.gp）、MusicXML（.xml/.mxl）和 ABC。
          文件和声音都只在本机处理。
        </p>
        <div className="import-pick-row">
          <label className={ready ? "primary import-pick" : "primary import-pick is-disabled"}>
            选择谱子
            <input
              type="file"
              accept={ACCEPT}
              disabled={!ready}
              onChange={(event) => void pick(event.currentTarget)}
            />
          </label>
          {file && <span className="import-file">{file}</span>}
        </div>
        {loading && <p className="hint">正在读取谱子…</p>}
        {error && <p className="bad">{error}</p>}
      </div>

      <div className="import-sheet-wrap">
        {!file && <p className="import-empty">选一个 Guitar Pro、MusicXML 或 ABC 文件，谱子会原样显示在这里。</p>}
        <div ref={hostRef} className={file ? "import-sheet" : "import-sheet is-empty"} />
      </div>

      {loaded && (
        <div className="import-player">
          <button className="play" onClick={() => apiRef.current?.playPause()}>{playing ? "暂停" : "播放"}</button>
          <button className="toggle" onClick={() => apiRef.current?.stop()}>停止</button>
          <div className="import-progress" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
          <span className="import-time">{timeText(position.current)} / {timeText(position.end)}</span>
        </div>
      )}
      {loaded && title && <p className="import-title">{title}</p>}
      <p className="hint">
        MIDI、文本 TAB、PDF 和本站 JSON 的导入在下一步接入：MIDI/文本会简化成单声部乐谱，PDF 只支持带文本层的 TAB。
      </p>
    </section>
  );
}
