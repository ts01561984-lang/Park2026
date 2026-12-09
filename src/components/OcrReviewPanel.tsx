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
    <div className="section-heading"><div><span className="eyebrow">REVIEW BEFORE LOOKUP</span><h2>確認車牌與車格</h2></div></div>
    <label className="field-label" htmlFor="plate-input">車牌號碼</label>
    <input id="plate-input" className="text-input plate-input" value={plateInput} onChange={event => onPlateInputChange(event.target.value.toUpperCase())} placeholder="例如 ABC-1234" autoCapitalize="characters"/>
    {candidates.length > 0 && <div className="candidate-row"><span className="hint">OCR 候選，點選可帶入：</span>{candidates.map(item => <button className="candidate-chip" key={item.plate} onClick={() => onPlateInputChange(item.plate)}>{item.plate}</button>)}</div>}
    <label className="field-label" htmlFor="space-input">車格號碼（選填）</label>
    <input id="space-input" className="text-input" value={spaceNumber} onChange={event => onSpaceNumberChange(event.target.value)} placeholder="例如 A-05"/>
    <button className="btn btn-primary btn-full" onClick={onConfirmLookup} disabled={plateInput.trim().length < 5}>確認車號並查詢月租名單</button>
    <p className="hint">辨識結果可能有誤，查詢前請先核對車牌。系統不會只依 OCR 結果自動判定放行。</p>
    {crops.length > 0 && <div className="preview-grid">{crops.map((crop, index) => <figure key={index}><img src={crop.dataUrl} alt={crop.label}/><figcaption>{crop.label}</figcaption></figure>)}</div>}
    {rawText && <details className="raw-text"><summary>查看 OCR 原始文字（{assetSource === "local" ? "指定本機資產" : "線上預設資產"}）</summary><pre>{rawText}</pre></details>}
  </section>;
}