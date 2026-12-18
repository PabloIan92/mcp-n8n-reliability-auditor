# n8n Reliability Auditor MCP

n8n Reliability Auditor MCP is an Apify Standby MCP server that statically audits exported n8n workflow JSON offline and returns a 0-100 reliability score plus concrete fixes.

Catch silent n8n workflow failures, missing webhook dead-letter queues, hardcoded API secrets, and infinite loop risks before they drop production orders. This **Apify Standby MCP server** lets **automation engineers, SaaS teams, and n8n agencies** statically audit any exported n8n workflow JSON in under 60 seconds and get a 0-100 reliability score plus concrete fixes.

[Run on Apify Store](https://apify.com/pabloian92/mcp-n8n-reliability-auditor) | [GitHub Source](https://github.com/PabloIan92/mcp-n8n-reliability-auditor) | [Glama MCP Listing](https://glama.ai/mcp/servers/PabloIan92/mcp-n8n-reliability-auditor)

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-pabloian92-mcp-n8n-reliability-auditor-94f2cca0/badge.svg)](https://www.tensorblock.co/mcp/servers/github-pabloian92-mcp-n8n-reliability-auditor-94f2cca0)

[![Apify Actor](https://img.shields.io/badge/Apify-Standby%20MCP%20Actor-08AEE9?logo=apify)](https://apify.com/pabloian92/mcp-n8n-reliability-auditor)
[![Glama MCP Server](https://glama.ai/mcp/servers/PabloIan92/mcp-n8n-reliability-auditor/badges/score.svg)](https://glama.ai/mcp/servers/PabloIan92/mcp-n8n-reliability-auditor)

## Quickstart (Connect in Under 60 Seconds)

Add to Claude Desktop, Cursor, Windsurf, or any Streamable HTTP MCP client:

```json
{
  "mcpServers": {
    "n8n-reliability-auditor": {
      "url": "https://pabloian92--mcp-n8n-reliability-auditor.apify.actor/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_API_TOKEN"
      }
    }
  }
}
```

Or run a 1-command audit via `curl`:

```bash
curl -X POST "https://pabloian92--mcp-n8n-reliability-auditor.apify.actor/mcp" \
  -H "Authorization: Bearer YOUR_APIFY_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"audit_n8n_workflow","arguments":{"workflowJson":{"name":"Stripe Webhook Handler","nodes":[{"id":"1","name":"Webhook","type":"n8n-nodes-base.webhook","parameters":{"path":"stripe"},"settings":{}},{"id":"2","name":"Process Payment","type":"n8n-nodes-base.httpRequest","parameters":{"url":"https://api.stripe.com/v1/charges"},"settings":{}}],"connections":{"Webhook":{"main":[[{"node":"Process Payment","type":"main","index":0}]]}}},"auditMode":"full","includeRecommendations":true}}}'
```

## 5 Static Reliability Audit Rules

Tool: `audit_n8n_workflow` (inputs: `workflowJson`, optional `auditMode`, optional `includeRecommendations`). Verified by **14 automated unit tests** (`npm test`, Node.js 22+).

| Category | Severity | Score Deduction | What It Catches |
| :--- | :--- | :---: | :--- |
| `missing_retry` | medium | -15 | External-call nodes (HTTP, DB, webhook) missing `retryOnFail` |
| `webhook_no_dlq` | high | -20 | Webhook triggers lacking dead-letter queue or idempotency key |
| `hardcoded_secret` | critical | -25 | API keys, tokens, or passwords embedded in node parameters |
| `infinite_loop_risk` | critical | -30 | Self-referencing connections or multi-node cycles without conditional breaks |
| `missing_error_trigger` | high | -15 | No Error Trigger node for workflow-level failure handling |

## Sample JSON Output

```json
{
  "workflowName": "Stripe Webhook Handler",
  "nodeCount": 2,
  "reliabilityScore": 45,
  "scoreMax": 100,
  "findings": [
    {
      "category": "webhook_no_dlq",
      "severity": "high",
      "deduction": 20,
      "evidence": "Webhook trigger has no DLQ or idempotency guard",
      "remediation": "Add idempotency check and dead-letter queue replay before downstream calls",
      "nodeId": "1",
      "nodeName": "Webhook"
    },
    {
      "category": "missing_retry",
      "severity": "medium",
      "deduction": 15,
      "evidence": "External call node lacks retryOnFail",
      "remediation": "Enable retryOnFail with bounded backoff",
      "nodeId": "2",
      "nodeName": "Process Payment"
    },
    {
      "category": "missing_error_trigger",
      "severity": "high",
      "deduction": 15,
      "evidence": "No Error Trigger node configured",
      "remediation": "Attach an Error Trigger workflow for failure alerts",
      "nodeId": null,
      "nodeName": "workflow_root"
    }
  ],
  "roiRecommendation": {
    "reliabilityScore": 45,
    "riskLevel": "high",
    "estimatedMonthlyLossUsd": 300
  }
}
```

## Transparent Pay-Per-Event Pricing & ROI

| Event | Price (USD) | When Charged |
| :--- | :---: | :--- |
| `n8n-workflow-audit` | **$0.05** | Once per successfully returned workflow audit |
| `apify-actor-start` | **$0.00005** | One-time Standby container initialization |

- **Manual vs. Automated ROI:** Manually reviewing a 30-node client n8n export for retry settings, secret leaks, and webhook failure modes takes 30-60 minutes. This MCP audits it deterministically in under 1 second for **$0.05**.
- **Apify Free Tier:** Apify's free tier ($5/month platform credit) covers up to **99 workflow audits per month**.
- **Zero-charge guarantee on invalid inputs:** Malformed requests or failed executions are never billed.

### Need Drop-In Webhook Reliability? (Webhook DLQ Shield)

When webhook reliability gaps are found, you can deploy [Webhook DLQ Shield](https://pablian.gumroad.com/l/dtczmd):

| Tier | Price | Deliverable |
| :--- | :---: | :--- |
| **Self-Serve Template** | **$99** | Pre-built n8n workflow JSON with DLQ queue, idempotency keys, auto-replay logic, and setup guide ([Gumroad](https://pablian.gumroad.com/l/dtczmd)) |
| **Done-For-You Implementation** | **$499** | Custom deployment in your n8n instance, end-to-end tests, monitoring dashboard, 30-day support |

Open-source core: [github.com/PabloIan92/webhook-dlq-shield](https://github.com/PabloIan92/webhook-dlq-shield).

## Security, Zero-Credentials & Privacy

- **Zero-credentials & read-only:** Never connects to your n8n instance and requires no n8n API keys or OAuth tokens. Inspects only the exported JSON you supply.
- **Stateless & no data stored:** Analysis runs strictly in memory inside the isolated Apify Standby container; workflow JSON is never stored externally.
- **Non-intrusive static check:** Makes zero outbound HTTP calls to your webhook endpoints or third-party APIs.

## Local Development

```bash
git clone https://github.com/PabloIan92/mcp-n8n-reliability-auditor.git
cd mcp-n8n-reliability-auditor
npm ci && npm test && npm start
```

Set `ACTOR_TEST_PAY_PER_EVENT=true` to simulate local PPE charges on port `3000` (`GET /health`, `POST /mcp`).

## FAQ & Limitations

### Does this auditor execute my n8n workflow or call external APIs?
No. It is 100% static analysis on the exported workflow JSON (`Workflow / Export` in the n8n UI). No live nodes or third-party endpoints are triggered.

### Are my n8n credentials exposed when I export workflow JSON?
n8n exports reference saved credentials by name/ID rather than raw values, and this auditor does not resolve credential stores. It only flags literal secrets hardcoded directly inside node parameters.

### Why did cycle detection flag an intentional loop in my workflow?
Static graph traversal flags self-referencing or cyclic node connections that lack a clear conditional exit. Review cycle findings against your loop termination condition and n8n queue mode before applying changes.
