export type OcrPlateCandidate = {
  plate: string;
  confidence: number;
  sourceText?: string;
};

export function normalizePlate(value: string): string {
  return value.toUpperCase().replace(/[\s\-_.:：]/g, "").replace(/[^A-Z0-9]/g, "");
}

export function isPlausibleTaiwanPlate(value: string): boolean {
  const plate = normalizePlate(value);
  // Keep the check broad: Taiwanese plate formats have changed over time.
  return plate.length >= 5 && plate.length <= 7 && /[A-Z]/.test(plate) && /\d/.test(plate);
}

export function extractPlateCandidates(text: string): OcrPlateCandidate[] {
  const compact = text.toUpperCase().replace(/[^A-Z0-9]/g, " ");
  const matches = compact.match(/[A-Z0-9]{5,7}/g) ?? [];
  const seen = new Set<string>();
  return matches.flatMap(candidate => {
    const plate = normalizePlate(candidate);
    if (!isPlausibleTaiwanPlate(plate) || seen.has(plate)) return [];
    seen.add(plate);
    return [{ plate, confidence: 0, sourceText: candidate }];
  }).slice(0, 8);
}