import { describe, it, expect } from "vitest";
import { auditPalette, VISION_MODES } from "@/charts/audit";
import { fromCss } from "@/charts/palette/distance";

const white = fromCss("#ffffff");

describe("auditPalette", () => {
  it("reports fail (not vacuous pass) for an empty palette", () => {
    const report = auditPalette([], white);
    expect(report.overall).toBe("fail");
  });

  it("passes a clearly separated two-color palette on white", () => {
    const report = auditPalette([fromCss("#1e3a8a"), fromCss("#c2410c")], white);
    expect(report.overall).toBe("pass");
  });

  it("warns, as chart-color-audit does, when two hues share a lightness in grayscale", () => {
    // Blue and red, but ΔE 0.82 apart in grayscale: the old 0.5 floor passed it.
    const report = auditPalette([fromCss("#1d4ed8"), fromCss("#b91c1c")], white);
    expect(report.overall).toBe("warn");
    expect(report.engine?.warnings.some((w) => w.startsWith("grayscale"))).toBe(true);
  });

  it("audits exactly the runtime vision-mode list", () => {
    const report = auditPalette([fromCss("#1d4ed8")], white);
    expect(report.perVision.map((v) => v.mode)).toEqual([...VISION_MODES]);
  });
});
