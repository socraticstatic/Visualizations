// The privacy policy says the count holds a tool name and a time. These tests
// are that promise: nothing a caller sends may reach the stored row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import handler from '../api/mcp.js';
import { countToolCalls, usageRows, COUNTED_TOOLS, SITE, TEST_HEADER } from '../lib/usage.js';

const PROD = { VERCEL_ENV: 'production' };
const callBody = (name, args = {}) => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
function recorder(respond = async () => ({ ok: true, status: 201 })) {
  const sent = [];
  return { sent, post: (url, init) => { sent.push({ url, ...init }); return respond(); } };
}

test('a counted row is the site and the tool name, and nothing the caller sent', async () => {
  const { sent, post } = recorder();
  const body = callBody('audit_palette', { colors: ['#0057b8', '#c0ffee'], background: '#123456', roles: ['secret-client'] });
  await countToolCalls({ headers: { 'user-agent': 'agent/9', 'x-forwarded-for': '203.0.113.7' }, body }, { env: PROD, post });
  assert.equal(sent.length, 1);
  assert.deepEqual(JSON.parse(sent[0].body), [{ site: SITE, name: 'audit_palette' }]);
  assert.doesNotMatch(JSON.stringify(sent[0]), /0057b8|c0ffee|123456|secret-client|agent\/9|203\.0\.113/i);
});

test('an unknown tool name is dropped, not stored', () => {
  assert.deepEqual(usageRows(callBody('#0057b8')), []);
  assert.deepEqual(usageRows(callBody('__proto__')), []);
});

test('only tool calls count: discovery, health checks and malformed bodies do not', () => {
  for (const body of [{ method: 'initialize' }, { method: 'tools/list' }, undefined, null, 'x', [null], { method: 'tools/call' }]) {
    assert.deepEqual(usageRows(body), []);
  }
});

test('previews, local runs and the contract tests are not counted', async () => {
  const { sent, post } = recorder();
  const body = callBody('build_ramp');
  await countToolCalls({ headers: {}, body }, { env: {}, post });
  await countToolCalls({ headers: {}, body }, { env: { VERCEL_ENV: 'preview' }, post });
  await countToolCalls({ headers: { [TEST_HEADER]: '1' }, body }, { env: PROD, post });
  assert.equal(sent.length, 0);
});

test('a hub that is down or refuses never throws', async () => {
  const req = { headers: {}, body: callBody('solve_palette') };
  await countToolCalls(req, { env: PROD, post: async () => { throw new Error('down'); } });
  await countToolCalls(req, { env: PROD, post: async () => ({ ok: false, status: 400 }) });
});

// Through the real handler over HTTP: the four counted names are the four
// tools served, and the caller gets the answer without waiting for the hub.
test('the handler answers before a slow hub does, and counts every tool it serves', async (t) => {
  const realFetch = globalThis.fetch;
  const before = process.env.VERCEL_ENV;
  const rows = [];
  let hubDone = false;
  // Stands in for Vercel: whatever is not handed to waitUntil by the time the
  // answer ends is lost when the function is paused.
  const CONTEXT = Symbol.for('@vercel/request-context');
  const contextBefore = globalThis[CONTEXT];
  const kept = [];
  let answered = false;
  globalThis[CONTEXT] = { get: () => ({ waitUntil: (p) => kept.push({ p, answered }) }) };
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes('/rest/v1/site_events')) return realFetch(url, init);
    rows.push(...JSON.parse(init.body));
    await new Promise((r) => setTimeout(r, 700));
    hubDone = true;
    return { ok: true, status: 201 };
  };
  process.env.VERCEL_ENV = 'production';
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    req.body = JSON.parse(Buffer.concat(chunks).toString());
    answered = false;
    res.on('finish', () => { answered = true; });
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (b) => res.end(JSON.stringify(b));
    await handler(req, res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => {
    globalThis.fetch = realFetch;
    if (contextBefore === undefined) delete globalThis[CONTEXT]; else globalThis[CONTEXT] = contextBefore;
    if (before === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = before;
    server.closeAllConnections(); server.close();
  });
  const rpc = async (body) => {
    const r = await realFetch(`http://127.0.0.1:${server.address().port}/mcp`, {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(body),
    });
    return JSON.parse((await r.text()).split('\n').find((l) => l.startsWith('data:')).slice(5)).result;
  };
  const listed = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
  assert.deepEqual(listed.tools.map((x) => x.name).sort(), [...COUNTED_TOOLS].sort());
  assert.equal(rows.length, 0);
  const answer = await rpc(callBody('audit_palette', { colors: ['#777777', '#787878'], background: '#ffffff' }));
  assert.equal(answer.structuredContent.verdict, 'fail');
  assert.equal(hubDone, false, 'the answer waited for the hub');
  assert.deepEqual(rows, [{ site: SITE, name: 'audit_palette' }]);
  const { p, answered: tooLate } = kept.at(-1);
  assert.equal(tooLate, false, 'the count was handed over after the answer ended');
  await p;
  assert.equal(hubDone, true, 'waitUntil did not hold the function until the row was stored');
});
