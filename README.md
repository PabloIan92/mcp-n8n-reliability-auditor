# n8n Reliability Auditor MCP

[![Apify Actor](https://img.shields.io/badge/Apify-Standby%20MCP%20Actor-08AEE9?logo=apify)](https://apify.com/pabloian92/mcp-n8n-reliability-auditor)
[![Glama MCP Server](https://glama.ai/mcp/servers/PabloIan92/mcp-n8n-reliability-auditor/badges/score.svg)](https://glama.ai/mcp/servers/PabloIan92/mcp-n8n-reliability-auditor)

Apify Standby MCP server that statically audits n8n workflow JSON for reliability risks. Returns structured findings, a 0–100 reliability score, and an ROI-based cross-sell recommendation for **Webhook DLQ Shield** ($99 Self-serve / $499 Done-For-You).

## Tools

| Tool | Input | Output | Event Price |
|------|-------|--------|-------------|
| `audit_n8n_workflow` | `workflowJson` (object or string), `auditMode?`, `includeRecommendations?` | Findings, reliability score, ROI recommendation | $0.05 |
| `apify-actor-start` | — | Actor initialization marker | $0.00005 |

## Audit Categories

| Category | Severity | Deduction | Description |
|----------|----------|-----------|-------------|
| `missing_retry` | medium | 15 | External-call nodes (HTTP, DB, webhook) without `retryOnFail` |
| `webhook_no_dlq` | high | 20 | Webhook triggers lacking DLQ or idempotency key |
| `hardcoded_secret` | critical | 25 | API keys, tokens, passwords embedded in parameters/credentials |
| `infinite_loop_risk` | critical | 30 | Self-referencing connections or cyclic graphs without conditional breaks |
| `missing_error_trigger` | high | 15 | No Error Trigger node for workflow-level error handling |

## Quick Start

```bash
# Local (Node.js 22+)
npm ci
npm test          # runs node --test
npm start         # starts on port 3000, GET /health, POST /mcp
```

**Environment variables** (local testing only):
- `ACTOR_TEST_PAY_PER_EVENT=true` — simulates `Actor.charge()` calls
- `ACTOR_WEB_SERVER_PORT=3000` — override listen port

## Deploy to Apify (Pay-Per-Event)

1. `apify login`
2. `apify push` from this directory — `.actor/actor.json` enables Standby mode at `/mcp`
3. In Apify Console → Actor → **Pricing** → set **Pay per event**
4. Verify event names and USD prices match `.actor/pay_per_event.json`
5. Set a per-run spending limit and test via Standby URL with your Apify token

**MCP client config after deploy:**
```json
{
  "mcpServers": {
    "n8n-reliability-auditor": {
      "url": "https://pabloian92--mcp-n8n-reliability-auditor.apify.actor/mcp",
      "headers": { "Authorization": "Bearer YOUR_APIFY_API_TOKEN" }
    }
  }
}
```

## Cross-Sell: Webhook DLQ Shield

When webhook reliability gaps are detected, the auditor recommends:

| Tier | Price | Deliverable |
|------|-------|-------------|
| **Self-serve Template** | **$99** | Pre-built n8n workflow template (JSON) with DLQ queue, idempotency keys, auto-replay logic, and setup guide |
| **Done-For-You Implementation** | **$499** | Custom deployment in your n8n instance (cloud/self-hosted), end-to-end testing, monitoring dashboard, 30-day support |

→ **Gumroad:** https://pablian.gumroad.com/l/dtczmd  
→ **GitHub (open-source core):** https://github.com/PabloIan92/webhook-dlq-shield

## Example MCP Call

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "audit_n8n_workflow",
    "arguments": {
      "workflowJson": {
        "name": "Stripe Webhook Handler",
        "nodes": [
          { "id": "1", "name": "Webhook", "type": "n8n-nodes-base.webhook", "parameters": { "path": "stripe" }, "settings": {} },
          { "id": "2", "name": "Process Payment", "type": "n8n-nodes-base.httpRequest", "parameters": { "url": "https://api.stripe.com/v1/charges" }, "settings": {} }
        ],
        "connections": { "1": { "main": [[{ "node": "2", "type": "main", "index": 0 }]] } }
      },
      "auditMode": "full",
      "includeRecommendations": true
    }
  }
}
```

## Output Structure

```json
{
  "workflowName": "Stripe Webhook Handler",
  "nodeCount": 2,
  "reliabilityScore": 45,
  "scoreMax": 100,
  "findings": [
    { "category": "webhook_no_dlq", "severity": "high", "deduction": 20, "evidence": "...", "remediation": "...", "nodeId": "1", "nodeName": "Webhook" },
    { "category": "missing_retry", "severity": "medium", "deduction": 15, "evidence": "...", "remediation": "...", "nodeId": "2", "nodeName": "Process Payment" },
    { "category": "missing_error_trigger", "severity": "high", "deduction": 15, "evidence": "...", "remediation": "...", "nodeId": null, "nodeName": "workflow_root" }
  ],
  "remediationSummary": [...],
  "roiRecommendation": {
    "reliabilityScore": 45,
    "riskLevel": "high",
    "crossSell": {
      "product": "Webhook DLQ Shield",
      "tiers": [
        { "name": "Self-serve Template", "priceUsd": 99, "description": "..." },
        { "name": "Done-For-You Implementation", "priceUsd": 499, "description": "..." }
      ],
      "recommendedTier": "Self-serve Template",
      "reasoning": "1 webhook(s) without DLQ/idempotency protection"
    },
    "estimatedMonthlyLossUsd": 300,
    "reasoning": [...]
  },
  "limitations": [...]
}
```

## Limitations

- Static analysis only — no live execution testing
- Credentials referenced by name are not resolved; only hardcoded values detected
- Cycle detection may flag intentional feedback loops with conditional breaks
- Review remediation against your n8n version and queue mode before applying

## Requirements

- Node.js ≥ 22
- Apify account (for Pay-Per-Event billing)
- n8n workflow JSON export (Workflow → Export in n8n UI)

## License

Private — part of Monetization HQ prototype series. Built by [Pablo Ian Laurino](https://github.com/PabloIan92).


## Glama MCP Server Listing

[![PabloIan92/mcp-n8n-reliability-auditor MCP server](https://glama.ai/mcp/servers/PabloIan92/mcp-n8n-reliability-auditor/badges/score.svg)](https://glama.ai/mcp/servers/PabloIan92/mcp-n8n-reliability-auditor)

Browse the server's tools, check its quality score, and test it online using [MCP Inspector](https://glama.ai/mcp/inspector) on the [Glama MCP server listing](https://glama.ai/mcp/servers/PabloIan92/mcp-n8n-reliability-auditor).
