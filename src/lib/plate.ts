export type OcrPlateCandidate = { plate: string; confidence: number; sourceText?: string; };

export function normalizePlate(value: string): string {
  return value.toUpperCase().replace(/[\\s\\-_.:：]/g, "").replace(/[^A-Z0-9]/g, "");
}

export function isPlausibleTaiwanPlate(value: string): boolean {
  const plate = normalizePlate(value);
  return plate.length >= 5 && plate.length <= 7 && /[A-Z]/.test(plate) && /\\d/.test(plate);
}

export function extractPlateCandidates(text: string): OcrPlateCandidate[] {
  const seen = new Set<string>();
  const candidates: OcrPlateCandidate[] = [];
  // OCR 常把車牌的英文字母與數字分成不同區塊，跨行合併也能找候選。
  const tokens = text.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  for (let start = 0; start < tokens.length; start++) {
    let joined = "";
    for (let end = start; end < Math.min(tokens.length, start + 3); end++) {
      joined += tokens[end];
      if (joined.length > 7) break;
      if (isPlausibleTaiwanPlate(joined) && !seen.has(joined)) {
        seen.add(joined);
        candidates.push({ plate: joined, confidence: 0, sourceText: tokens.slice(start, end + 1).join(" ") });
      }
    }
  }
  const compact = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compact.length >= 5 && compact.length <= 7 && isPlausibleTaiwanPlate(compact) && !seen.has(compact)) {
    seen.add(compact);
    candidates.push({ plate: compact, confidence: 0, sourceText: text.trim() });
  }
  return candidates.slice(0, 8);
}
