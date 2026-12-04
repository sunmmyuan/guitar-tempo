import { useEffect, useRef } from "react";

export function Toast(props: { message: string; onUndo: () => void; onClose: () => void }) {
  const close = useRef(props.onClose);
  close.current = props.onClose;

  useEffect(() => {
    const timer = window.setTimeout(() => close.current(), 6000);
    return () => window.clearTimeout(timer);
  }, [props.message]);

  return (
    <div className="toast" role="status">
      <span>{props.message}</span>
      <button className="toast-undo" onClick={props.onUndo}>撤销</button>
      <button className="toast-x" aria-label="关闭" onClick={props.onClose}>×</button>
    </div>
  );
}
