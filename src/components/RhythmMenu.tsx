import { useEffect, useRef, useState } from "react";
import { rhythmById, type RhythmId } from "../model/rhythm";
import { RhythmMark } from "./RhythmMark";

export function RhythmMenu(props: {
  value: RhythmId;
  items: { id: RhythmId; disabled?: boolean }[];
  onPick: (id: RhythmId) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function close(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <div className="rhythm-menu" ref={root}>
      <button
        className="rhythm-menu-button"
        aria-label={rhythmById(props.value).label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <RhythmMark id={props.value} />
        <span className="rhythm-trigger-name">{rhythmById(props.value).label}</span>
        <span className="chevron" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="rhythm-menu-list" role="listbox" aria-label="节奏">
          {props.items.map((item) => (
            <button
              key={item.id}
              role="option"
              aria-selected={item.id === props.value}
              aria-label={rhythmById(item.id).label}
              disabled={item.disabled}
              className={item.id === props.value ? "on" : ""}
              onClick={() => {
                props.onPick(item.id);
                setOpen(false);
              }}
            >
              <RhythmMark id={item.id} />
              <span className="rhythm-option-name">{rhythmById(item.id).label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
