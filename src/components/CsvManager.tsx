import { useRef, useState } from "react";
import { Database, FileUp, Trash2 } from "lucide-react";
import { importCsvFile, type CsvImportResult } from "@/lib/csv-roster";
type Props = { savedRoster: CsvImportResult | null; useDemo: boolean; onToggleDemo: (value: boolean) => void; onImportSuccess: (result: CsvImportResult) => void; onClearRoster: () => void };
export function CsvManager({ savedRoster, useDemo, onToggleDemo, onImportSuccess, onClearRoster }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const handleFile = async (file?: File) => {
    if (!file) return;
    setError(""); setNotice(""); setBusy(true);
    try {
      const parsed = await importCsvFile(file);
      onImportSuccess(parsed);
      setNotice(\`匯入成功：\${parsed.validCount.toLocaleString()} 筆車號已儲存在這支手機。\`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "CSV 匯入失敗。");
    } finally { setBusy(false); if (inputRef.current) inputRef.current.value = ""; }
  };
  return <section className="panel">
    <div className="section-heading"><div><span className="eyebrow">LOCAL CSV ROSTER</span><h2>本機月租名單</h2></div><Database size={20}/></div>
    <div className="roster-summary">
      <div><strong>{savedRoster?.validCount?.toLocaleString() ?? "0"}</strong><span>有效格式車號</span></div>
      <div><strong>{savedRoster?.totalRows?.toLocaleString() ?? "0"}</strong><span>CSV 資料列</span></div>
      <div><strong>{savedRoster?.invalidCount?.toLocaleString() ?? "0"}</strong><span>略過筆數</span></div>
    </div>
    {savedRoster && <p className="hint">檔案：{savedRoster.fileName} · 匯入時間：{new Date(savedRoster.importedAt).toLocaleString("zh-TW")}</p>}
    <div className="camera-controls">
      <button className="btn btn-primary" disabled={busy} onClick={() => inputRef.current?.click()}><FileUp size={17}/>{busy ? "匯入中…" : "選擇 CSV 匯入"}</button>
      <input ref={inputRef} hidden type="file" accept=".csv,text/csv" onChange={event => void handleFile(event.target.files?.[0])}/>
      {savedRoster && <button className="btn btn-light" onClick={() => { onClearRoster(); setNotice("已清除本機名單。"); }}><Trash2 size={16}/> 清除名單</button>}
    </div>
    {error && <p className="message-error">{error}</p>}{notice && <p className="message-success">{notice}</p>}
    {savedRoster?.warnings.map((warning, index) => <p className="hint" key={index}>{warning}</p>)}
    <label className="demo-toggle"><input type="checkbox" checked={useDemo} onChange={event => onToggleDemo(event.target.checked)}/> 使用展示資料測試（不會修改正式 CSV）</label>
    <p className="hint">CSV 只保存在目前手機瀏覽器的本機儲存空間，不會上傳到 GitHub 或自動同步。清除瀏覽器網站資料可能會一併刪除名單。</p>
  </section>;
}