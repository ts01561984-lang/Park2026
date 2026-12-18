import type { CropPreview } from "@/lib/plate-ocr";
import type { OcrPlateCandidate } from "@/lib/plate";

type Props = {
  plateInput: string; onPlateInputChange: (value: string) => void;
  spaceNumber: string; onSpaceNumberChange: (value: string) => void;
  candidates: OcrPlateCandidate[]; crops: CropPreview[]; rawText: string;
  assetSource: "local" | "online-fallback" | null; onConfirmLookup: () => void;
};
export function OcrReviewPanel(props: Props) {
  const { plateInput, onPlateInputChange, spaceNumber, onSpaceNumberChange, candidates, crops, rawText, assetSource, onConfirmLookup } = props;
  return <section className="panel">
    <div className="section-heading"><div><span className="eyebrow">AUTO LOOKUP</span><h2>車牌自動辨識</h2></div></div>
    <label className="field-label" htmlFor="plate-input">車牌號碼</label>
    <input id="plate-input" className="text-input plate-input" value={plateInput} onChange={event => onPlateInputChange(event.target.value.toUpperCase())} placeholder="例如 ABC-1234" autoCapitalize="characters"/>
    {candidates.length > 0 && <div className="candidate-row"><span className="hint">OCR 候選，點選可帶入：</span>{candidates.map(item => <button className="candidate-chip" key={item.plate} onClick={() => onPlateInputChange(item.plate)}>{item.plate}</button>)}</div>}
    <label className="field-label" htmlFor="space-input">車格號碼（選填）</label>
    <input id="space-input" className="text-input" value={spaceNumber} onChange={event => onSpaceNumberChange(event.target.value)} placeholder="例如 A-05"/>
    <button className="btn btn-primary btn-full" onClick={onConfirmLookup} disabled={plateInput.trim().length < 5}>手動查詢（自動辨識失敗時使用）</button>
    <p className="hint">辨識成功後會自動查詢並加入掃描紀錄；信心度不足時不會自動存檔。此按鈕只作為手動備用。</p>
    {crops.length > 0 && <div className="preview-grid">{crops.map((crop, index) => <figure key={index}><img src={crop.dataUrl} alt={crop.label}/><figcaption>{crop.label}</figcaption></figure>)}</div>}
    {rawText && <details className="raw-text"><summary>查看 OCR 原始文字（{assetSource === "local" ? "指定本機資產" : "線上預設資產"}）</summary><pre>{rawText}</pre></details>}
  </section>;
}