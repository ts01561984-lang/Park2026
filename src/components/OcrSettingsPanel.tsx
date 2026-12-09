import { useState } from "react";
import { Settings2 } from "lucide-react";
import { saveOcrAssetConfig, type OcrAssetConfig } from "@/lib/plate-ocr";
export function OcrSettingsPanel({ config, onConfigChange }: { config: OcrAssetConfig; onConfigChange: (value: OcrAssetConfig) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(config);
  const update = (key: keyof OcrAssetConfig, value: string) => setDraft(current => ({ ...current, [key]: value }));
  const save = () => { saveOcrAssetConfig(draft); onConfigChange(draft); setOpen(false); };
  return <section className="panel settings-panel">
    <button className="settings-trigger" onClick={() => { setDraft(config); setOpen(value => !value); }}><span><Settings2 size={18}/> OCR 引擎設定</span><span>{open ? "收合 −" : "展開 ＋"}</span></button>
    {open && <div className="settings-content">
      <p className="hint">一般使用者請保留空白，讓 OCR 使用預設線上資源。若已將 Tesseract worker、core、eng.traineddata 放在同網域伺服器，再填入完整網址。</p>
      <label className="field-label">Worker JavaScript 路徑</label><input className="text-input" value={draft.workerPath} onChange={event => update("workerPath", event.target.value)} placeholder="留白使用預設"/>
      <label className="field-label">OCR Core 路徑</label><input className="text-input" value={draft.corePath} onChange={event => update("corePath", event.target.value)} placeholder="留白使用預設"/>
      <label className="field-label">語言模型資料夾路徑</label><input className="text-input" value={draft.langPath} onChange={event => update("langPath", event.target.value)} placeholder="留白使用預設"/>
      <button className="btn btn-primary btn-full" onClick={save}>儲存 OCR 設定</button>
    </div>}
  </section>;
}