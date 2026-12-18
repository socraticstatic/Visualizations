/**
 * One palette, one verdict, on every surface. The app's audit panel, the
 * hosted MCP (chart-color-mcp.vercel.app) and `npx chart-color-audit` all
 * judge a categorical palette with chart-color-audit's defaults. If this test
 * fails, two surfaces now answer the same question differently.
 */
import { describe, expect, it } from "vitest";
import { audit } from "chart-color-audit";
import { auditPalette } from "../audit";
import { fromCss } from "../palette/distance";
import { BENCHMARKS } from "../benchmarks";

const CORPUS: Record<string, string[]> = {
  "Tableau 10": ["#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F", "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC"],
  "README three": ["#4E79A7", "#F28E2B", "#E15759"],
  "near-white": ["#f7f7f7", "#eeeeee", "#e5e5e5"],
  "Okabe-Ito four": ["#0072B2", "#E69F00", "#009E73", "#CC79A7"],
  "blue and orange": ["#1e3a8a", "#c2410c"],
  ...Object.fromEntries(BENCHMARKS.map((b) => [b.name, b.hexes])),
};

describe("engine parity", () => {
  for (const bg of ["#ffffff", "#0b0e14"]) {
    for (const [name, colors] of Object.entries(CORPUS)) {
      it(`${name} on ${bg}`, () => {
        const app = auditPalette(colors.map(fromCss), fromCss(bg));
        const cli = audit({ colors, background: bg });
        expect(app.overall).toBe(cli.verdict);
        for (const v of app.perVision) {
          const mode = v.mode === "achromatopsia" ? "grayscale" : v.mode;
          const c = cli.perVision.find((x) => x.mode === mode)!;
          expect(v.pass, `${name} ${v.mode}`).toBe(c.pass);
          expect(v.threshold, `${name} ${v.mode}`).toBe(c.floor);
        }
      });
    }
  }

  it("fails Tableau 10 under deuteranopia, the verdict the old 0.1 floor missed", () => {
    const app = auditPalette(CORPUS["Tableau 10"].map(fromCss), fromCss("#ffffff"));
    expect(app.perVision.find((v) => v.mode === "deutan")!.pass).toBe(false);
  });
});
