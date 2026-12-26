# chart-color-mcp

The Chart Color System as a read-only MCP server: the same engine as the app (npm `chart-color-system`), callable by any assistant. The app is static on GitHub Pages, so this directory is its own Vercel project (`chart-color-mcp`, team socraticstatics-projects), deployed from here, not from the Pages workflow.

- Endpoint: `https://chart-color-mcp.vercel.app/mcp`
- Claude connector directory: published as Chart Color Audit, https://claude.ai/directory/connectors/chart-color-audit (approved 2026-12-20). This endpoint is the listing's URL, so a deploy here changes the published connector.
- Docs for humans and assistants: https://socraticstatic.github.io/Visualizations/mcp-docs.html (source: `public/mcp-docs.html`)
- Tools: `solve_palette` (anchored, audited categorical palette), `audit_palette` (pass / warn / fail with the numbers), `simulate_palette` (deutan, protan, tritan, achromatopsia), `build_ramp` (sequential or diverging)
- Usage: each tool call adds one anonymous row (tool name and time, never arguments) to the shared analytics hub, table `site_events`, site `chart-color-mcp`. Code: `lib/usage.js`. The write is handed to Vercel's `waitUntil`; without it the function is paused before the row is stored. After a deploy, check for a new row: a quiet log does not prove one. Production only, and the contract tests are excluded by header. If this changes, change the privacy policy in chart-color-audit `docs/privacy.md` and the Privacy section of `public/mcp-docs.html` first.
- Engine version is reported in every result (`engine_version`); bump the `chart-color-system` dependency to ship a new engine.

Deploy and verify:

```bash
cd mcp && npm run deploy && npm test
```

`npm test` runs the contract tests against production plus the local card and handler tests; `MCP_BASE=<preview url> npm test` runs the contract tests against a preview deployment.

Release to the MCP Registry (`io.github.socraticstatic/chart-color-system`): bump `version` in `server.json` and `package.json` (one number, the server reports it), deploy, then tag `mcp-v<version>` and push the tag. `.github/workflows/publish-mcp.yml` publishes over GitHub OIDC and refuses a tag that disagrees with the card or with what the live server reports.
