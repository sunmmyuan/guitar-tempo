import type { ReactNode } from "react";
import type { HzNote } from "../model/theory";
import type { EarStatus } from "../audio/useEar";

export type TabId = "metro" | "score" | "fret";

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
  children: ReactNode;
}) {
  return (
    <div className="stage">
      <div className="phone">
        <header className="top">
          <h1 className="brand">琴房</h1>
          <div className="hear" aria-live="polite">
            {props.status === "on" && props.live?.inTune ? <strong>{heardText(props.status, props.live)}</strong> : heardText(props.status, props.live)}
          </div>
          {props.save && (
            <>
              <button className="text-btn" aria-expanded={props.save.open} disabled={props.save.busy} onClick={props.save.onToggle}>
                保存
              </button>
              {props.save.open && (
                <div className="menu" role="menu" aria-label="保存乐谱">
                  <button className="text-btn" role="menuitem" onClick={() => props.save?.onPick("png")}>图片</button>
                  <button className="text-btn" role="menuitem" onClick={() => props.save?.onPick("pdf")}>PDF</button>
                </div>
              )}
            </>
          )}
        </header>
        <main>{props.children}</main>
        <nav className="nav">
          {(["metro", "score", "fret"] as const).map((id) => (
            <button key={id} className={props.tab === id ? "on" : ""} onClick={() => props.onTab(id)}>
              {id === "metro" ? "节拍" : id === "score" ? "乐谱" : "指板"}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
