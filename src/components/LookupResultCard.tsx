import type { PlateLookupResult } from "@/lib/csv-roster";
import { CheckCircle2, CircleHelp, Clock3, ShieldAlert, XCircle } from "lucide-react";
export function LookupResultCard({ result, isDemoMode }: { result: PlateLookupResult; isDemoMode: boolean }) {
  const styles = {
    active: { icon: <CheckCircle2/>, className: "result-active" },
    expired: { icon: <Clock3/>, className: "result-warn" },
    inactive: { icon: <ShieldAlert/>, className: "result-warn" },
    "not-found": { icon: <CircleHelp/>, className: "result-neutral" },
    invalid: { icon: <XCircle/>, className: "result-warn" }
  }[result.status];
  return <section className={\`result-card \${styles.className}\`}>
    <div className="result-top">{styles.icon}<span>{result.label}</span>{isDemoMode && <small>展示資料</small>}</div>
    <strong className="result-plate">{result.normalizedPlate || "—"}</strong>
    <p>{result.message}</p>
    {result.record && <div className="result-meta">
      <span>起始：{result.record.startDate}</span><span>結束：{result.record.endDate}</span>
      {result.record.spaceNumber && <span>名單位置：{result.record.spaceNumber}</span>}
    </div>}
    {result.spaceNumber && <div className="result-meta"><span>本次車格：{result.spaceNumber}</span></div>}
    <p className="result-caution">此結果僅供管理員核對名單，實際進出仍請依停車場規定人工確認。</p>
  </section>;
}