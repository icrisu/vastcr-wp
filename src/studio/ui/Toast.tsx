import { CheckCircle2, AlertTriangle, Info } from "lucide-react";
import { useEditor } from "../store";

export function Toast() {
  const notice = useEditor((s) => s.notice);
  if (!notice) return null;
  const Icon = notice.kind === "error" ? AlertTriangle : notice.kind === "success" ? CheckCircle2 : Info;
  return (
    <div className={`st-toast st-toast--${notice.kind}`} role="status" aria-live="polite">
      <Icon size={16} color={notice.kind === "error" ? "var(--st-danger)" : notice.kind === "success" ? "var(--st-success)" : "var(--st-accent)"} />
      <span>{notice.text}</span>
    </div>
  );
}
