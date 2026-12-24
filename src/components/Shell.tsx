import type { ReactNode } from "react";
import type { HzNote } from "../model/theory";
import type { EarStatus } from "../audio/useEar";

export type TabId = "tune" | "metro" | "score" | "fret" | "rhythm" | "import";

function TabIcon(props: { id: TabId }) {
  if (props.id === "tune") {
    return (
      <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 3v6.5a4 4 0 0 0 8 0V3" />
        <path d="M12 13.5V21" />
        <path d="M9 21h6" />
      </svg>
    );
  }
  if (props.id === "metro") {
    return (
      <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 3h6l4 17H5L9 3Z" />
        <path d="M12 8v8" />
        <circle cx="12" cy="16" r="1.3" />
        <path d="M4 21h16" />
      </svg>
    );
  }
  if (props.id === "score") {
    return (
      <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="9" cy="17" r="2.6" />
        <path d="M11.6 17V5l6.4 2.4" />
      </svg>
    );
  }
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 7h18M3 11h18M3 15h18M3 19h18M7 5v16M12 5v16M17 5v16" />
    </svg>
  );
}

function heardText(status: EarStatus, live: HzNote | null): string {
  if (status === "denied") return "麦克风被拒绝";
  if (status === "error") return "麦克风打不开";
  if (status !== "on") return "麦克风未开";
  if (!live) return "在听";
  if (!live.inTune) return `${live.name} 不稳`;
  if (live.cents > 12) return `${live.name} 偏高`;
  if (live.cents < -12) return `${live.name} 偏低`;
  return live.name;
}

const PAGE_NAME: Partial<Record<TabId, string>> = {
  rhythm: "写节奏",
  import: "导入谱子",
};

export function Shell(props: {
  tab: TabId;
  onTab: (tab: TabId) => void;
  status: EarStatus;
  live: HzNote | null;
  save?: {
    open: boolean;
    busy: boolean;
    onToggle: () => void;
    onPick: (kind: "png" | "pdf") => void;
  };
  playback?: { label: string; onStop: () => void };
  back?: () => void;
  children: ReactNode;
}) {
  const showHear = props.tab === "tune" || props.tab === "fret";
  const pageName = PAGE_NAME[props.tab];
  return (
    <div className="stage">
      <div className={`phone tab-${props.tab}`}>
        <header className="top">
          {props.back && (
            <button className="back-btn" onClick={props.back} aria-label="返回">←</button>
          )}
          <h1 className="brand">
            <svg className="brand-mark" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9.2" />
              <circle cx="12" cy="12" r="4.6" />
              <path d="M9.5 7.3v9.4M12 6.2v11.6M14.5 7.3v9.4" />
            </svg>
            <span>琴房</span>
          </h1>
          {pageName && <span className="brand-page">{pageName}</span>}
          <div className="top-actions">
            {showHear && (
              <div className="hear" aria-live="polite">
                <span className="hear-dot" data-status={props.status} data-live={Boolean(props.live?.inTune)} aria-hidden="true" />
                {props.status === "on" && props.live?.inTune ? <strong>{heardText(props.status, props.live)}</strong> : heardText(props.status, props.live)}
              </div>
            )}
            {props.save && (
              <div className="save-wrap">
                <button
                  className="text-btn save-btn"
                  aria-expanded={props.save.open}
                  disabled={props.save.busy}
                  onClick={props.save.onToggle}
                >
                  保存
                  <svg className="save-caret" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                {props.save.open && (
                  <div className="menu" role="menu" aria-label="保存乐谱">
                    <button className="menu-item" role="menuitem" onClick={() => props.save?.onPick("png")}>
                      保存为图片 <small>PNG</small>
                    </button>
                    <button className="menu-item" role="menuitem" onClick={() => props.save?.onPick("pdf")}>
                      保存为 PDF <small>PDF</small>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>
        <main>{props.children}</main>
        {props.playback && (
          <div className="now-playing" role="status">
            <span className="np-dot" aria-hidden="true" />
            <span className="np-text">{props.playback.label} · 播放中</span>
            <button className="np-stop" onClick={props.playback.onStop}>停止</button>
          </div>
        )}
        {props.tab !== "rhythm" && props.tab !== "import" && (
          <nav className="nav">
            {(["tune", "metro", "score", "fret"] as const).map((id) => (
              <button key={id} className={props.tab === id ? "on" : ""} onClick={() => props.onTab(id)} aria-current={props.tab === id ? "page" : undefined}>
                <TabIcon id={id} />
                <span>{id === "tune" ? "调音" : id === "metro" ? "节拍" : id === "score" ? "乐谱" : "指板"}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}
