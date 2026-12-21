import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

export type ToastType = "success" | "error" | "info";

export interface ToastMessage {
  id: string;
  message: string;
  type: ToastType;
}

interface ToastProps {
  toasts: ToastMessage[];
  onRemove: (id: string) => void;
}

const icons = { success: CircleCheck, error: CircleAlert, info: Info };

export function ToastContainer({ toasts, onRemove }: ToastProps) {
  return (
    <div className="toasts">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onRemove={onRemove} />
      ))}
    </div>
  );
}

function ToastItem({
  toast,
  onRemove,
}: {
  toast: ToastMessage;
  onRemove: (id: string) => void;
}) {
  const [held, setHeld] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const leave = useCallback(() => setLeaving(true), []);
  const Icon = icons[toast.type];
  const { title, output } = splitOutput(toast.message);

  // Stays put while the pointer is on it, so an error can be read and copied.
  useEffect(() => {
    if (held || leaving) return;
    const timer = setTimeout(leave, toast.type === "error" ? 12_000 : 3000);
    return () => clearTimeout(timer);
  }, [held, leaving, leave, toast.type]);

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => onRemove(toast.id), 140);
    return () => clearTimeout(timer);
  }, [leaving, onRemove, toast.id]);

  return (
    <div
      className={`toast ${toast.type} ${leaving ? "isLeaving" : ""}`}
      role={toast.type === "error" ? "alert" : "status"}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
    >
      <Icon size={15} />
      <p className="selectable">{title}</p>
      <button className="iconButton small" type="button" onClick={leave} aria-label="Dismiss" title="Dismiss">
        <X size={14} />
      </button>
      {output ? <pre>{output}</pre> : null}
    </div>
  );
}

/** "Push failed: <several lines from Git>" becomes a title and a block of output. */
function splitOutput(message: string) {
  const text = message.trim();
  if (!text.includes("\n")) return { title: text, output: "" };
  const label = /^([A-Z][^:\n]*): ([\s\S]+)$/.exec(text);
  if (label) return { title: label[1], output: label[2] };
  const end = text.indexOf("\n");
  return { title: text.slice(0, end), output: text.slice(end + 1) };
}
