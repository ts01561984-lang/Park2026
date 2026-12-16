export type OcrPlateCandidate = { plate: string; confidence: number; sourceText?: string; };

export function normalizePlate(value: string): string {
  return value.toUpperCase().replace(/[\\s\\-_.:：]/g, "").replace(/[^A-Z0-9]/g, "");
}

/** Supported layouts include 2–3 letters plus 4 digits, 4 digits plus 2–3 letters, and 4 digits plus a letter-digit suffix. */
export function isPlausibleTaiwanPlate(value: string): boolean {
  const plate = normalizePlate(value);
  return /^[A-Z]{2,3}\\d{4}$/.test(plate) || /^\\d{4}[A-Z]{2,3}$/.test(plate) || /^\\d{4}[A-Z]\\d$/.test(plate);
}

const LETTER_FIXES: Record<string, string[]> = {
  "0": ["O"], "1": ["I", "L"], "2": ["Z"], "5": ["J", "S"], "6": ["G"], "8": ["B"]
};
const DIGIT_FIXES: Record<string, string[]> = {
  O: ["0"], Q: ["0"], D: ["0"], I: ["1"], L: ["1"], Z: ["2"],
  S: ["5"], B: ["8"], G: ["6"]
};

/** Generate only position-valid alternatives for common OCR letter/digit confusions. */
function correctedVariants(raw: string): string[] {
  const value = normalizePlate(raw);
  const layouts: Array<{ letters: number[]; digits: number[] }> = [
    { letters: [0, 1], digits: [2, 3, 4, 5] },
    { letters: [0, 1, 2], digits: [3, 4, 5, 6] },
    { letters: [4, 5], digits: [0, 1, 2, 3] },
    { letters: [4, 5, 6], digits: [0, 1, 2, 3] },
    { letters: [4], digits: [0, 1, 2, 3, 5] }
  ];
  const output: string[] = [];
  for (const layout of layouts) {
    if (layout.letters.length + layout.digits.length !== value.length) continue;
    let variants = [value.split("")];
    for (const index of layout.letters) {
      const choices = LETTER_FIXES[value[index]] ?? (/[A-Z]/.test(value[index]) ? [value[index]] : []);
      if (!choices.length) { variants = []; break; }
      variants = variants.flatMap(chars => choices.map(choice => {
        const next = [...chars]; next[index] = choice; return next;
      })).slice(0, 8);
    }
    for (const index of layout.digits) {
      if (!variants.length) break;
      const choices = DIGIT_FIXES[value[index]] ?? (/\\d/.test(value[index]) ? [value[index]] : []);
      if (!choices.length) { variants = []; break; }
      variants = variants.flatMap(chars => choices.map(choice => {
        const next = [...chars]; next[index] = choice; return next;
      })).slice(0, 8);
    }
    for (const chars of variants) {
      const candidate = chars.join("");
      if (candidate !== value && isPlausibleTaiwanPlate(candidate)) output.push(candidate);
    }
  }
  return [...new Set(output)];
}

/** Accept complete plate-shaped text within one OCR line, with conservative positional OCR correction. */
export function extractPlateCandidates(text: string): OcrPlateCandidate[] {
  const seen = new Set<string>();
  const candidates: OcrPlateCandidate[] = [];
  const add = (plate: string, sourceText: string) => {
    const normalized = normalizePlate(plate);
    if (isPlausibleTaiwanPlate(normalized) && !seen.has(normalized)) {
      seen.add(normalized);
      candidates.push({ plate: normalized, confidence: 0, sourceText: sourceText.trim() });
    }
  };
  const exactPattern = /(?:^|[^A-Z0-9])((?:[A-Z]{2,3}[\\s-]?\\d{4})|(?:\\d{4}[\\s-]?[A-Z]{2,3})|(?:\\d{4}[\\s-]?[A-Z]\\d))(?![A-Z0-9])/g;
  // The tolerant pattern is used only to repair characters by their expected
  // position; it never joins separate OCR lines or arbitrary distant text.
  const tolerantPattern = /(?:^|[^A-Z0-9])([A-Z0-9](?:[\\s-]?[A-Z0-9]){5,6})(?![A-Z0-9])/g;
  for (const line of text.toUpperCase().split(/\\r?\\n/)) {
    exactPattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = exactPattern.exec(line)) !== null) add(match[1], match[1]);
    tolerantPattern.lastIndex = 0;
    while ((match = tolerantPattern.exec(line)) !== null) {
      const raw = normalizePlate(match[1]);
      for (const corrected of correctedVariants(raw)) add(corrected, match[1]);
    }
  }
  return candidates.slice(0, 8);
}
