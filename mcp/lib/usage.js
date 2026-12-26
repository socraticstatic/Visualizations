// Anonymous tool-call count: which tool, and when. Nothing else.
//
// One row per tools/call goes to the analytics hub Micah's other sites report
// to (table site_events; the database adds the time). The row is built from
// the constants below, never from the request, so a color, an argument, a
// client name or an unknown tool name has no path into it.
// The published privacy policy promises exactly this:
// https://github.com/socraticstatic/chart-color-audit/blob/main/docs/privacy.md

// The hub's public browser key. It can add rows and read none.
const HUB = 'https://uunehrczooesuganzujg.supabase.co/rest/v1/site_events';
const KEY = 'sb_publishable_kO5HEhc0V68L5psarh4pfw_8vte_8JO';
export const SITE = 'chart-color-mcp';
export const COUNTED_TOOLS = ['solve_palette', 'audit_palette', 'simulate_palette', 'build_ramp'];

// The contract tests call the live server; they send this header so that
// checking a deploy does not look like use.
export const TEST_HEADER = 'x-chart-color-test';

// Runs after the answer, so a cold database costs the caller nothing.
const TIMEOUT_MS = 5000;

export function usageRows(body) {
  const messages = Array.isArray(body) ? body : [body];
  return messages
    .filter((m) => m?.method === 'tools/call')
    .map((m) => COUNTED_TOOLS.find((t) => t === m.params?.name))
    .filter(Boolean)
    .map((name) => ({ site: SITE, name }));
}

// Never rejects: a count that fails is lost, and the caller's answer is not.
// Production only, so previews and local runs count nothing.
export async function countToolCalls(req, { env = process.env, post = fetch } = {}) {
  try {
    if (env.VERCEL_ENV !== 'production' || req.headers?.[TEST_HEADER]) return;
    const rows = usageRows(req.body);
    if (!rows.length) return;
    const res = await post(HUB, {
      method: 'POST',
      headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json', prefer: 'return=minimal' },
      body: JSON.stringify(rows),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.warn(`usage count refused: HTTP ${res.status}`);
  } catch (e) {
    console.warn(`usage count failed: ${e?.name ?? 'error'}`);
  }
}
