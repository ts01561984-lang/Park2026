import type { CropPreview } from "@/lib/plate-ocr";
import type { OcrPlateCandidate } from "@/lib/plate";

type Props = {
  plateInput: string; onPlateInputChange: (value: string) => void;
  spaceNumber: string; onSpaceNumberChange: (value: string) => void;
  candidates: OcrPlateCandidate[]; crops: CropPreview[]; rawText: string;
  assetSource: "local" | "online-fallback" | null; needsPhotoConfirmation: boolean; onConfirmLookup: () => void; onDeleteCandidate: (plate: string) => void;
};
export function OcrReviewPanel(props: Props) {
  const { plateInput, onPlateInputChange, spaceNumber, onSpaceNumberChange, candidates, crops, rawText, assetSource, needsPhotoConfirmation, onConfirmLookup, onDeleteCandidate } = props;
  return <section className="panel">
    <div className="section-heading"><div><span className="eyebrow">AUTO LOOKUP</span><h2>車牌自動辨識</h2></div></div>
    <label className="field-label" htmlFor="plate-input">車牌號碼</label>
    <input id="plate-input" className="text-input plate-input" value={plateInput} onChange={event => onPlateInputChange(event.target.value.toUpperCase())} placeholder="例如 ABC-1234" autoCapitalize="characters"/>
    {candidates.length > 0 && <div className="candidate-row"><span className="hint">OCR 候選，點選可帶入：</span>{candidates.map(item => <span className="inline-flex items-center gap-1" key={item.plate}><button className="candidate-chip" onClick={() => onPlateInputChange(item.plate)}>{item.plate}（{item.confidence}%）</button><button className="text-button" onClick={() => onDeleteCandidate(item.plate)} aria-label={`刪除 ${item.plate}`}>刪除</button></span>)}</div>}
    <label className="field-label" htmlFor="space-input">車格號碼（選填）</label>
    <input id="space-input" className="text-input" value={spaceNumber} onChange={event => onSpaceNumberChange(event.target.value)} placeholder="例如 A-05"/>
    <button className="btn btn-primary btn-full" onClick={onConfirmLookup} disabled={plateInput.trim().length < 5}>{needsPhotoConfirmation ? "確認車牌並加入紀錄" : "手動查詢（自動辨識失敗時使用）"}</button>
    <p className="hint">{needsPhotoConfirmation ? "請先核對照片辨識的車牌號碼；確認正確後才會加入下方紀錄。" : "相機連續三次辨識到相同車牌後，才會自動加入紀錄；照片辨識則需人工確認。此按鈕可作為手動查詢。"}</p>
    {crops.length > 0 && <div className="preview-grid">{crops.map((crop, index) => <figure key={index}><img src={crop.dataUrl} alt={crop.label}/><figcaption>{crop.label}</figcaption></figure>)}</div>}
    {rawText && <details className="raw-text"><summary>查看 OCR 原始文字（{assetSource === "local" ? "指定本機資產" : "線上預設資產"}）</summary><pre>{rawText}</pre></details>}
  </section>;
}