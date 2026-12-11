export type OcrPlateCandidate = { plate: string; confidence: number; sourceText?: string; };

export function normalizePlate(value: string): string {
  return value.toUpperCase().replace(/[\\s\\-_.:：]/g, "").replace(/[^A-Z0-9]/g, "");
}

/** Taiwan plate layouts supported here: 2–3 letters followed by 4 digits, or the reverse. */
export function isPlausibleTaiwanPlate(value: string): boolean {
  const plate = normalizePlate(value);
  return /^[A-Z]{2,3}\\d{4}$/.test(plate) || /^\\d{4}[A-Z]{2,3}$/.test(plate);
}

/**
 * Only accept a complete plate-shaped sequence found within one OCR line.
 * Never concatenate tokens from separate lines/regions: that caused background
 * text such as parking-bay markings to be combined into fabricated plate numbers.
 */
export function extractPlateCandidates(text: string): OcrPlateCandidate[] {
  const seen = new Set<string>();
  const candidates: OcrPlateCandidate[] = [];
  const pattern = /(?:^|[^A-Z0-9])((?:[A-Z]{2,3}[\\s-]?\\d{4})|(?:\\d{4}[\\s-]?[A-Z]{2,3}))(?![A-Z0-9])/g;
  for (const line of text.toUpperCase().split(/\\r?\\n/)) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(line)) !== null) {
      const plate = normalizePlate(match[1]);
      if (isPlausibleTaiwanPlate(plate) && !seen.has(plate)) {
        seen.add(plate);
        candidates.push({ plate, confidence: 0, sourceText: match[1].trim() });
      }
    }
  }
  return candidates.slice(0, 5);
}
