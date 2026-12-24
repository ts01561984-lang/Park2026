import { History, Trash2 } from "lucide-react";
import type { ScanLogEntry } from "@/lib/csv-roster";
export function ScanHistoryPanel({ entries, onDelete, onClear }: { entries: ScanLogEntry[]; onDelete: (id: string) => void; onClear: () => void }) {
  return <section className="panel">
    <div className="section-heading"><div><span className="eyebrow">RECENT ACTIVITY</span><h2>最近掃描紀錄</h2></div><button className="icon-button" title="清除紀錄" onClick={onClear}><Trash2 size={17}/></button></div>
    {!entries.length ? <p className="empty-state"><History size={22}/> 尚無掃描紀錄</p> : <div className="history-list">
      {entries.slice(0, 20).map(entry => <div className="history-item" key={entry.id}>
        <div><strong>{entry.plate}</strong><span>{new Date(entry.scannedAt).toLocaleString("zh-TW")}{entry.spaceNumber ? ` · 車格 ${entry.spaceNumber}` : ""}</span></div>
        <div className="history-status"><b className={`mini-status status-${entry.status}`}>{entry.label}</b>{entry.isDemoMode && <small>展示</small>}<button className="icon-button" title={`刪除 ${entry.plate} 紀錄`} aria-label={`刪除 ${entry.plate} 紀錄`} onClick={() => onDelete(entry.id)}><Trash2 size={15}/></button></div>
      </div>)}
    </div>}
  </section>;
}