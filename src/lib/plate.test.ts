import { describe, expect, it } from "vitest";
import { extractPlateCandidates, isPlausibleTaiwanPlate, normalizePlate } from "./plate";

describe("Park2026 license plate OCR parsing", () => {
  it("normalizes separators and case", () => {
    expect(normalizePlate(" abc-123 ")).toBe("ABC123");
  });

  it("accepts the four requested plate layouts", () => {
    expect(isPlausibleTaiwanPlate("ABC123")).toBe(true);
    expect(isPlausibleTaiwanPlate("ABC1234")).toBe(true);
    expect(isPlausibleTaiwanPlate("AB123")).toBe(true);
    expect(isPlausibleTaiwanPlate("AB12")).toBe(true);
    expect(isPlausibleTaiwanPlate("AB1234")).toBe(false);
    expect(isPlausibleTaiwanPlate("1234ABC")).toBe(false);
  });

  it("extracts exact candidates from OCR lines", () => {
    const candidates = extractPlateCandidates("noise text\nABC-123\nAB-12");
    expect(candidates.map(item => item.plate)).toContain("ABC123");
    expect(candidates.map(item => item.plate)).toContain("AB12");
  });

  it("repairs B and 8 confusion in a letter position", () => {
    expect(extractPlateCandidates("A8C123").map(item => item.plate)).toContain("ABC123");
  });

  it("repairs O and D confusion in digit positions", () => {
    expect(extractPlateCandidates("ABO12").map(item => item.plate)).toContain("AB012");
    expect(extractPlateCandidates("ABD23").map(item => item.plate)).toContain("AB023");
  });

  it("does not extract a plate embedded in a longer alphanumeric string", () => {
    expect(extractPlateCandidates("ABC123XYZ")).toEqual([]);
  });

  it("does not combine fragments across separate lines", () => {
    expect(extractPlateCandidates("ABC\n123")).toEqual([]);
  });
});
