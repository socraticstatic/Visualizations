// mcp/api/mcp.js — the Chart Color System as a tool assistants can call.
//
// A public, read-only MCP server over streamable HTTP, served at /mcp
// (vercel.json rewrites it here). Every tool runs the same engine the app at
// socraticstatic.github.io/Visualizations runs (npm: chart-color-system), so
// an assistant asked "six chart colors that keep my brand blue and survive
// deuteranopia" gets a solved, audited palette with the engine's own honesty
// lines, instead of a guess.
//
// Its own Vercel project (chart-color-mcp): the app is static on GitHub Pages.
// Stateless: fresh transport per POST, GET refused with a pointer to the docs,
// browser callers limited to the origins below. Server-to-server callers
// (ChatGPT, Claude) send no Origin.

import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { waitUntil } from '@vercel/functions';
import { z } from 'zod';
import { parse } from 'culori';
import { audit as engineAudit, contrastRatio as engineContrast, parseColor as engineParse } from 'chart-color-audit';
import { registerAuditPalette, AUDIT_PALETTE_INSTRUCTIONS } from 'chart-color-audit/mcp';
import {
  fromCss, solveCategorical, auditPalette, simulateColor, contrastRatio,
  sequentialRamp, divergingRamp, MAX_SLOTS, PALETTE_VERSION,
} from 'chart-color-system';
import { countToolCalls } from '../lib/usage.js';

// The package types declare VISION_MODES but its runtime barrel does not
// export it (0.7.3); importing it is a cold-start crash. Same five modes.
const VISION_MODES = ['normal', 'deutan', 'protan', 'tritan', 'achromatopsia'];

const APP = 'https://socraticstatic.github.io/Visualizations/';
const DOCS = `${APP}mcp-docs.html`;
// One version, declared once: the registry card. The server reports it, the
// discovery document serves it, and the publish workflow refuses a tag that
// disagrees with it.
export const VERSION = JSON.parse(readFileSync(new URL('../server.json', import.meta.url), 'utf8')).version;
const APP_ORIGIN = new URL(APP).origin;
const MAX_BODY_BYTES = 32 * 1024;
const ORIGINS = ['socraticstatic.github.io', 'chatgpt.com', 'openai.com', 'claude.ai', 'anthropic.com', 'localhost'];

// The solver accepts up to MAX_SLOTS, but the 2026-08-16 audit showed the
// lightness floor relaxes silently above six; the app says so and so do we.
const HONEST_CAP = 6;

const text = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] });
const fail = (msg) => ({ isError: true, content: [{ type: 'text', text: msg }] });
const RO_HINTS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
// The directory reads annotations.title for its listing, not only the tool's
// top-level title, so every tool carries its title in both places.
const ro = (title) => ({ title, ...RO_HINTS });
const r3 = (x) => (Number.isFinite(x) ? Math.round(x * 1000) / 1000 : x);

// --- 0.1.3 compatibility for audit_palette ----------------------------------
// 0.1.4 took audit_palette from chart-color-audit, which renamed its output
// (overall -> verdict, per_vision -> perVision) and made background required.
// These aliases redirect the old names to the new numbers so an existing
// client keeps reading the same fields. They are deprecated: new clients
// should read verdict and perVision.
const LEGACY_MODE = { grayscale: 'achromatopsia' };
export function legacyAudit(r) {
  if (!r || typeof r !== 'object' || !Array.isArray(r.perVision)) return {};
  // A 0.1.3 ramp=true call is now a sequential ramp audit: its steps stand in
  // for per_vision and its colors for per_color, measured against the background.
  const ramp = (!(r.colors?.length) && Array.isArray(r.ramps) && r.ramps[0]) || null;
  const bg = ramp ? engineParse(r.background?.hex ?? r.background) : null;
  const contrast = ramp
    ? ramp.colors.map((c, index) => {
        const ratio = engineContrast(engineParse(c.hex), bg);
        return { index, hex: c.hex, ratio, pass: ratio >= (r.floors?.minContrast ?? 3) };
      })
    : Array.isArray(r.contrast) ? r.contrast : [];
  const vision = ramp
    ? ramp.steps.map((v) => ({ mode: v.mode, minDeltaE: v.minDeltaE, floor: r.floors?.minStepDeltaE, pass: v.pass }))
    : r.perVision;
  const worst = contrast.reduce((m, c) => Math.min(m, c.ratio), Infinity);
  return {
    overall: r.verdict,
    per_vision: vision.map((v) => ({
      mode: LEGACY_MODE[v.mode] ?? v.mode,
      min_delta_e: r3(v.minDeltaE),
      threshold: r3(v.floor),
      pass: v.pass,
    })),
    bg_pass: contrast.every((c) => c.pass),
    worst_contrast_vs_bg: Number.isFinite(worst) ? r3(worst) : null,
    per_color: contrast.map((c) => ({ slot: c.index + 1, hex: c.hex, contrast_vs_background: r3(c.ratio) })),
    deprecated: 'overall, per_vision, bg_pass, worst_contrast_vs_bg and per_color are 0.1.3 names kept for compatibility. Read verdict, perVision and contrast instead.',
  };
}

function withLegacyAudit(server) {
  return new Proxy(server, {
    get(target, prop, receiver) {
      if (prop !== 'registerTool') return Reflect.get(target, prop, receiver);
      return (name, config, handler) => {
        if (name !== 'audit_palette') return target.registerTool(name, config, handler);
        const inputSchema = {
          ...config.inputSchema,
          // 0.1.3 defaulted the background to white and took ramp=true for
          // a sequential scale. Both still work.
          background: config.inputSchema.background.optional(),
          ramp: z.boolean().optional().describe('Deprecated (0.1.3): true audits colors as a sequential ramp. Prefer sequential.'),
        };
        const annotations = { ...config.annotations, title: config.annotations?.title ?? config.title };
        return target.registerTool(name, { ...config, inputSchema, annotations }, async (args, extra) => {
          const { ramp, ...rest } = args;
          const call = { ...rest, background: rest.background ?? '#ffffff' };
          if (ramp && !call.sequential && Array.isArray(call.colors) && call.colors.length >= 2) {
            call.sequential = call.colors;
            call.colors = [];
          }
          const res = await handler(call, extra);
          if (res?.isError || !res?.structuredContent) return res;
          const structured = { ...res.structuredContent, ...legacyAudit(res.structuredContent) };
          return {
            ...res,
            structuredContent: structured,
            content: res.content.map((c, i) => (i === 0 && c.type === 'text' ? { ...c, text: JSON.stringify(structured, null, 2) } : c)),
          };
        });
      };
    },
  });
}

function color(css, what = 'color') {
  let c;
  try { c = fromCss(String(css).trim()); } catch { c = undefined; }
  if (!c || !Number.isFinite(c.rgb.r) || !Number.isFinite(c.oklab.l)) {
    throw new Error(`Unrecognized ${what} "${css}". Use #hex, rgb(), hsl(), or a CSS color name.`);
  }
  // The engine's records carry no opacity, so read it here. A translucent
  // color was once measured as if solid: "transparent" on white came back as
  // black at 21:1 and passed.
  const alpha = parse(String(css).trim())?.alpha;
  return alpha !== undefined && alpha < 1 ? { ...c, alpha: Math.max(0, alpha) } : c;
}
const isTranslucent = (c) => c.alpha !== undefined && c.alpha < 1;

// A color that must be opaque for the tool to mean anything: a background,
// an anchor the solver keeps exactly, a ramp endpoint, a color to simulate
// with no background to blend it into.
function solid(css, what = 'color') {
  const c = color(css, what);
  if (isTranslucent(c)) {
    throw new Error(`The ${what} "${css}" is translucent (alpha ${r3(c.alpha)}). Give the opaque color it renders as.`);
  }
  return c;
}

const colors = (list, what) => list.map((s) => solid(s, what));
const isDark = (bg) => bg.oklab.l < 0.5;
const appUrl = (n, bg) => `${APP}#n=${n}&t=${isDark(bg) ? 'dark' : 'light'}&v=normal`;

function auditOut(palette, bg, ramp = false) {
  const a = auditPalette(palette, bg, ramp);
  return {
    overall: a.overall,
    bg_pass: a.bgPass,
    worst_contrast_vs_bg: r3(a.worstContrastVsBg),
    per_vision: a.perVision.map((v) => ({ mode: v.mode, min_delta_e: r3(v.minDeltaE), threshold: r3(v.threshold), pass: v.pass })),
  };
}

// A bare palette, judged by chart-color-audit: the engine behind audit_palette,
// the npm package, the CLI and the GitHub Action. Perceptual mode, because an
// assistant hands these colors on without the app's dash, decal and shape.
function verdictFor(palette, bg) {
  const r = engineAudit({ colors: palette.map((c) => c.hex), background: bg.hex });
  return {
    engine: 'chart-color-audit', mode: r.mode, verdict: r.verdict, failures: r.failures, warnings: r.warnings,
    per_vision: r.perVision.map((v) => ({ mode: v.mode, min_delta_e: r3(v.minDeltaE), floor: v.floor, pass: v.pass })),
    worst_contrast_vs_bg: r3(Math.min(...r.contrast.map((c) => c.ratio))),
  };
}

function buildServer() {
  const server = new McpServer(
    { name: 'chart-color-system', version: VERSION },
    {
      instructions:
        'The Chart Color System solves, audits and simulates chart color palettes: categorical palettes that stay distinguishable under normal vision and colorblindness (deuteranopia, protanopia, tritanopia, achromatopsia), with WCAG non-text contrast against the chart background. ' +
        'Use solve_palette when the user needs colors (pass brand colors as anchors; they are kept exactly, in slot order). Use audit_palette to judge colors they already have. Use simulate_palette to show what a colorblind reader sees. Use build_ramp for sequential or diverging scales. ' +
        `Numbers are OKLab distances and WCAG contrast ratios from engine ${PALETTE_VERSION}; report them and the relaxations honestly. The honest safe cap for categorical slots is ${HONEST_CAP}; above that, recommend a second encoding (shape, dash, position). ` +
        'solve_palette also returns app_url, which opens the Chart Color System builder at the same slot count and theme; the link does not carry the solved colors. ' +
        'Every verdict here, from audit_palette and inside solve_palette, comes from chart-color-audit, the same engine as its npm package, CLI and GitHub Action. ' +
        AUDIT_PALETTE_INSTRUCTIONS,
    },
  );

  server.registerTool('solve_palette', {
    title: 'Solve a chart palette',
    description: `Generate a categorical chart palette of n colors (1-${MAX_SLOTS}) that maximizes perceptual separation under normal vision and colorblindness, with the given brand colors locked as anchors in slot order. Returns the palette, the worst pair distances, the engine's relaxation notes, a full accessibility audit against the background, and app_url, a link that opens the builder at the same slot count and theme (it does not carry these colors). Honest cap is ${HONEST_CAP} slots; above that the result says so.`,
    inputSchema: {
      n: z.number().int().min(1).max(MAX_SLOTS).default(6).describe('Number of categorical slots'),
      anchors: z.array(z.string()).max(MAX_SLOTS).default([]).describe('Brand or required colors, kept exactly, in slot order (CSS syntax)'),
      background: z.string().default('#ffffff').describe('Chart background color'),
      grid: z.string().optional().describe('Gridline color; defaults to a light or dark gray to match the background'),
      posture: z.enum(['kpi', 'comparative', 'exploratory']).default('comparative').describe('kpi: few strong colors; comparative: balanced; exploratory: many muted'),
    },
    annotations: ro('Solve a chart palette'),
  }, async ({ n, anchors, background, grid, posture }) => {
    try {
      const bg = solid(background, 'background');
      const gridC = solid(grid ?? (isDark(bg) ? '#374151' : '#e5e7eb'), 'grid');
      const locks = colors(anchors, 'anchor');
      const r = solveCategorical({ n, posture, background: bg, grid: gridC, locks });
      return text({
        palette: r.palette.map((c, i) => ({ slot: i + 1, hex: c.hex, locked: i < locks.length, contrast_vs_background: r3(contrastRatio(c, bg)) })),
        min_pair_delta_e: r3(r.minPairDeltaE),
        min_cvd_delta_e: r3(r.minCvdDeltaE),
        worst_pair: r.worstPair.map((i) => i + 1),
        relaxations: r.relaxations,
        audit: verdictFor(r.palette, bg),
        note: n > HONEST_CAP
          ? `Above ${HONEST_CAP} slots the engine relaxes its lightness floor and some pairs may be distinguishable only by position; pair the color with a shape, dash or label encoding.`
          : undefined,
        posture, background: bg.hex, grid: gridC.hex, engine_version: PALETTE_VERSION, app_url: appUrl(n, bg),
      });
    } catch (e) { return fail(e.message); }
  });

  // One definition of audit_palette everywhere: schema, wording and engine.
  // Wrapped so clients written against 0.1.3 keep working: see legacyAudit.
  registerAuditPalette(withLegacyAudit(server), { maxColors: 64 });

  server.registerTool('simulate_palette', {
    title: 'Simulate colorblind vision',
    description: 'Show what each color looks like to readers with deuteranopia or protanopia (Machado 2009), tritanopia (Brettel 1997, as chart-color-audit simulates it) or no color at all (achromatopsia: grayscale, Rec. 709 luminance), so an assistant can describe or render the palette as a colorblind reader sees it.',
    inputSchema: {
      colors: z.array(z.string()).min(1).max(24).describe('Colors in slot order (CSS syntax)'),
      modes: z.array(z.enum(VISION_MODES)).optional().describe('Vision modes to simulate; default all'),
    },
    annotations: ro('Simulate colorblind vision'),
  }, async ({ colors: list, modes }) => {
    try {
      const pal = colors(list, 'color');
      const wanted = modes && modes.length ? modes : VISION_MODES;
      const simulated = {};
      for (const m of wanted) simulated[m] = pal.map((c, i) => ({ slot: i + 1, hex: c.hex, simulated_hex: simulateColor(c, m).hex }));
      return text({ simulated, engine_version: PALETTE_VERSION });
    } catch (e) { return fail(e.message); }
  });

  server.registerTool('build_ramp', {
    title: 'Build a sequential or diverging ramp',
    description: 'Build an evenly spaced perceptual (OKLab) color scale: sequential from start to end, or diverging from start through mid to end. Returns the steps and a background-contrast audit (pairwise separation is not judged for ramps).',
    inputSchema: {
      kind: z.enum(['sequential', 'diverging']),
      start: z.string().describe('First color (or the negative end of a diverging scale)'),
      end: z.string().describe('Last color (or the positive end)'),
      mid: z.string().optional().describe('Middle color for a diverging scale; default a neutral near the background'),
      steps: z.number().int().min(3).max(24).default(7),
      background: z.string().default('#ffffff'),
    },
    annotations: ro('Build a sequential or diverging ramp'),
  }, async ({ kind, start, end, mid, steps, background }) => {
    try {
      const bg = solid(background, 'background');
      const a = solid(start, 'start'), b = solid(end, 'end');
      const ramp = kind === 'sequential'
        ? sequentialRamp(a, b, steps)
        : divergingRamp(a, solid(mid ?? (isDark(bg) ? '#4b5563' : '#f5f5f4'), 'mid'), b, steps);
      return text({
        kind, ramp: ramp.map((c, i) => ({ step: i + 1, hex: c.hex, contrast_vs_background: r3(contrastRatio(c, bg)) })),
        audit: auditOut(ramp, bg, true), background: bg.hex, engine_version: PALETTE_VERSION,
      });
    } catch (e) { return fail(e.message); }
  });

  return server;
}

function originOk(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { const h = new URL(o).hostname; return ORIGINS.some((d) => h === d || h.endsWith('.' + d)); } catch { return false; }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin && originOk(req) ? req.headers.origin : APP_ORIGIN);
  res.setHeader('Access-Control-Allow-Headers', 'content-type, mcp-protocol-version, mcp-session-id, accept, authorization');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'mcp-protocol-version');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!originOk(req)) { res.status(403).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Origin not allowed' }, id: null }); return; }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: `This server is stateless: send JSON-RPC over POST. Docs: ${DOCS}` }, id: null });
    return;
  }
  // The largest real call is 64 short color strings, a few KB. zod 3
  // walks every element of an array before .max() refuses it, so an oversized
  // list would cost memory before the schema said no. Refuse it here instead.
  const declared = Number(req.headers['content-length'] || 0);
  const size = declared || (req.body ? JSON.stringify(req.body).length : 0);
  if (size > MAX_BODY_BYTES) {
    res.status(413).json({ jsonrpc: '2.0', error: { code: -32600, message: `Request too large (${size} bytes; limit ${MAX_BODY_BYTES})` }, id: null });
    return;
  }
  // The caller never waits for the count. waitUntil is what keeps the function
  // running until the count is stored: 0.1.9 awaited it after the answer
  // instead, Vercel paused the function once the answer was sent, and no row
  // arrived.
  waitUntil(countToolCalls(req));
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
