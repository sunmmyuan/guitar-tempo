import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

export type WheelItem = {
  value: string;
  content: ReactNode;
  disabled?: boolean;
};

function peekFor(itemHeight: number) {
  return Math.max(8, Math.min(16, Math.round(itemHeight * 0.22)));
}

export function Wheel(props: {
  label: string;
  items: WheelItem[];
  value: string;
  onChange: (value: string) => void;
  onPick?: (value: string) => void;
  itemHeight?: number;
  named?: boolean;
}) {
  const itemHeight = props.itemHeight ?? 44;
  const peek = peekFor(itemHeight);
  const index = Math.max(0, props.items.findIndex((item) => item.value === props.value));
  const [shift, setShift] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ y: number; t: number } | null>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef(index);
  const goRef = useRef<(next: number) => void>(() => {});
  indexRef.current = index;
  const windowHeight = itemHeight + peek * 2;

  function go(next: number) {
    const direction = Math.sign(next - index) || 1;
    let target = Math.max(0, Math.min(props.items.length - 1, next));
    if (props.items[target]?.disabled) {
      let cursor = target;
      while (cursor >= 0 && cursor < props.items.length && props.items[cursor].disabled) cursor += direction;
      if (cursor < 0 || cursor >= props.items.length || props.items[cursor].disabled) {
        cursor = target;
        while (cursor >= 0 && cursor < props.items.length && props.items[cursor].disabled) cursor -= direction;
      }
      if (cursor < 0 || cursor >= props.items.length || props.items[cursor].disabled) return;
      target = cursor;
    }
    const item = props.items[target];
    if (item && item.value !== props.value) props.onChange(item.value);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    drag.current = null;
    setDragging(false);
    setShift(0);
    if (!start) return;
    const dy = event.clientY - start.y;
    if (Math.abs(dy) < 8) {
      const bounds = event.currentTarget.getBoundingClientRect();
      const local = event.clientY - bounds.top;
      if (local < peek) go(index - 1);
      else if (local > peek + itemHeight) go(index + 1);
      else if (!props.items[index]?.disabled) props.onPick?.(props.items[index].value);
      return;
    }
    const elapsed = Math.max(16, performance.now() - start.t);
    const coast = (-dy / elapsed) * 90;
    const steps = Math.round((-dy + coast) / itemHeight);
    go(index + Math.max(-4, Math.min(4, steps)));
  }

  goRef.current = go;
  useEffect(() => {
    const node = windowRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      goRef.current(indexRef.current + (event.deltaY > 0 ? 1 : -1));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <div
      className={dragging ? "wheel is-dragging" : "wheel"}
      style={{ ["--item" as string]: `${itemHeight}px`, ["--window" as string]: `${windowHeight}px`, ["--peek" as string]: `${peek}px` }}
    >
      {props.named && <span className="wheel-name">{props.label}</span>}
      <div
        ref={windowRef}
        className="wheel-window"
        role="listbox"
        aria-label={props.label}
        aria-activedescendant={`${props.label}-${props.value}`}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp") { event.preventDefault(); go(index - 1); }
          if (event.key === "ArrowDown") { event.preventDefault(); go(index + 1); }
          if (event.key === "Enter" && !props.items[index]?.disabled) props.onPick?.(props.items[index].value);
        }}
        onPointerDown={(event) => {
          drag.current = { y: event.clientY, t: performance.now() };
          setDragging(true);
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          setShift(event.clientY - drag.current.y);
        }}
        onPointerUp={finish}
        onPointerCancel={() => { drag.current = null; setDragging(false); setShift(0); }}
      >
        <div className="wheel-band" />
        <div className="wheel-track" style={{ transform: `translateY(${peek - index * itemHeight + shift}px)` }}>
          {props.items.map((item) => (
            <div
              key={item.value}
              id={`${props.label}-${item.value}`}
              className={`wheel-item${item.value === props.value ? " is-current" : ""}${item.disabled ? " is-disabled" : ""}`}
              role="option"
              aria-selected={item.value === props.value}
            >
              <div className="wheel-face">{item.content}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
