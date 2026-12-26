// Contract test for the deployed Chart Color System MCP server. Runs against
// MCP_BASE (default: production) so it is the post-deploy verdict:
//   MCP_BASE=https://chart-color-mcp-xxxx.vercel.app npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

const BASE = (process.env.MCP_BASE || 'https://chart-color-mcp.vercel.app').replace(/\/$/, '');
const HEADERS = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18', 'x-chart-color-test': '1' };

async function rpc(method, params = {}, id = 1) {
  const res = await fetch(`${BASE}/mcp`, { method: 'POST', headers: HEADERS, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) });
  assert.equal(res.status, 200, `${method} status`);
  const body = await res.text();
  const json = body.trim().startsWith('{') ? JSON.parse(body) : JSON.parse(body.split('\n').find((l) => l.startsWith('data:')).slice(5));
  assert.equal(json.error, undefined, `${method} error`);
  return json.result;
}
const call = async (name, args) => rpc('tools/call', { name, arguments: args });
const parse = (r) => JSON.parse(r.content[0].text);

test('initialize identifies the chart color system', async () => {
  const r = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  assert.equal(r.serverInfo.name, 'chart-color-system');
  assert.match(r.instructions, /colorblind/i);
  // Only solve_palette returns app_url, and the link carries the slot count
  // and theme, not the colors. Directory review checks that descriptions
  // match behavior, so the instructions must not promise more.
  assert.doesNotMatch(r.instructions, /every result carries app_url/i);
  assert.match(r.instructions, /does not carry the solved colors/);
});

test('GET is refused politely with a pointer to the docs', async () => {
  const res = await fetch(`${BASE}/mcp`, { headers: { accept: 'text/event-stream' } });
  assert.equal(res.status, 405);
  assert.match((await res.json()).error.message, /mcp-docs/);
});

test('tools/list: four read-only tools, annotated', async () => {
  const r = await rpc('tools/list');
  assert.deepEqual(r.tools.map((t) => t.name).sort(), ['audit_palette', 'build_ramp', 'simulate_palette', 'solve_palette']);
  for (const t of r.tools) {
    assert.equal(t.annotations?.readOnlyHint, true, t.name);
    // The directory flags a tool whose annotations carry no title.
    assert.equal(t.annotations?.title, t.title, t.name);
    assert.ok(t.title, t.name);
    assert.ok(t.description.length > 40, t.name);
  }
});

test('solve_palette keeps the anchor in slot 1 and returns an audited, linkable palette', async () => {
  const d = parse(await call('solve_palette', { n: 6, anchors: ['#0057b8'] }));
  assert.equal(d.palette.length, 6);
  assert.equal(d.palette[0].hex, '#0057b8');
  assert.equal(d.palette[0].locked, true);
  assert.ok(d.min_pair_delta_e > 0);
  assert.ok(['pass', 'warn', 'fail'].includes(d.audit.verdict));
  assert.equal(d.audit.engine, 'chart-color-audit');
  assert.match(d.app_url, /socraticstatic\.github\.io\/Visualizations/);
});

test('solve_palette above the honest cap says so instead of pretending', async () => {
  const d = parse(await call('solve_palette', { n: 9 }));
  assert.equal(d.palette.length, 9);
  assert.match(d.note, /6/);
});

test('audit_palette fails grays one unit apart (chart-color-audit floor is OKLab ΔE 2)', async () => {
  const d = parse(await call('audit_palette', { colors: ['#777777', '#787878', '#797979'], background: '#ffffff' }));
  assert.equal(d.verdict, 'fail');
  assert.ok(d.perVision.some((v) => v.pass === false));
});

// The verdict that had to change: the old engine passed Tableau 10 under
// deuteranopia against a 0.1 floor. Every surface now fails it.
test('audit_palette fails Tableau 10 under deuteranopia, as chart-color-audit does', async () => {
  const t10 = ['#4E79A7', '#F28E2B', '#E15759', '#76B7B2', '#59A14F', '#EDC948', '#B07AA1', '#FF9DA7', '#9C755F', '#BAB0AC'];
  const d = parse(await call('audit_palette', { colors: t10, background: '#ffffff' }));
  assert.equal(d.verdict, 'fail');
  const deutan = d.perVision.find((v) => v.mode === 'deutan');
  assert.equal(deutan.pass, false);
  assert.ok(deutan.minDeltaE < 1);
});

// 0.1.3 clients read overall / per_vision and could omit the background.
// The old names redirect to the new numbers; nothing a client read went away.
test('audit_palette keeps the 0.1.3 field names as aliases of the new ones', async () => {
  const d = parse(await call('audit_palette', { colors: ['#4E79A7', '#F28E2B', '#E15759'] }));
  assert.equal(d.verdict, 'fail');
  assert.equal(d.overall, d.verdict);
  assert.equal(d.per_vision.length, d.perVision.length);
  for (const [i, v] of d.perVision.entries()) {
    const old = d.per_vision[i];
    assert.equal(old.pass, v.pass);
    assert.equal(old.threshold, Math.round(v.floor * 1000) / 1000);
    assert.equal(old.mode, v.mode === 'grayscale' ? 'achromatopsia' : v.mode);
  }
  assert.equal(d.bg_pass, false);
  assert.equal(d.worst_contrast_vs_bg, 2.419);
  assert.equal(d.per_color[1].slot, 2);
  assert.match(d.deprecated, /verdict, perVision/);
});

test('audit_palette still takes the 0.1.3 ramp flag', async () => {
  const d = parse(await call('audit_palette', { colors: ['#deebf7', '#9ecae1', '#3182bd', '#08519c'], background: '#ffffff', ramp: true }));
  assert.equal(d.ramps[0].kind, 'sequential');
  assert.equal(d.overall, d.verdict);
  assert.equal(d.per_vision.length, 5);
  assert.equal(d.per_color.length, 4);
  assert.equal(d.bg_pass, false, 'the palest step is under 3:1 on white');
});

test('simulate_palette returns one row per vision mode', async () => {
  const d = parse(await call('simulate_palette', { colors: ['#0057b8', '#d62828'] }));
  assert.deepEqual(Object.keys(d.simulated).sort(), ['achromatopsia', 'deutan', 'normal', 'protan', 'tritan']);
  assert.equal(d.simulated.deutan.length, 2);
});

test('build_ramp: sequential and diverging', async () => {
  const s = parse(await call('build_ramp', { kind: 'sequential', start: '#e0f2fe', end: '#0c4a6e', steps: 5 }));
  assert.equal(s.ramp.length, 5);
  assert.equal(s.ramp[0].hex, '#e0f2fe');
  const dv = parse(await call('build_ramp', { kind: 'diverging', start: '#b91c1c', mid: '#f5f5f4', end: '#1d4ed8', steps: 7 }));
  assert.equal(dv.ramp.length, 7);
});

test('a bad color is a tool error, not a crash', async () => {
  const r = await call('audit_palette', { colors: ['not-a-color'], background: '#ffffff' });
  assert.equal(r.isError, true);
});

// Fails against a deployment that predates the transparency fix: that server
// measures "transparent" as solid black, 21:1, and passes it.
test('audit_palette measures a transparent color as it renders, not as black', async () => {
  const out = parse(await call('audit_palette', { colors: ['transparent'], background: '#ffffff' }));
  assert.equal(out.contrast[0].ratio, 1);
  assert.equal(out.contrast[0].pass, false);
  assert.equal(out.verdict, 'fail');
});
