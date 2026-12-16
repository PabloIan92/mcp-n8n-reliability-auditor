import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { Actor } from 'apify';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

import { auditN8nWorkflow } from './logic.js';

async function billAndReturn(eventName, result) {
    if (process.env.APIFY_IS_AT_HOME === '1' || process.env.ACTOR_TEST_PAY_PER_EVENT === 'true') {
        const charge = await Actor.charge({ eventName });
        if (charge.chargedCount !== 1) throw new Error('Pay-per-event budget exhausted; no result returned.');
    }
    return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
}

export function createMcpServer() {
    const server = new McpServer({ name: 'n8n-reliability-auditor', version: '1.0.0' });
    server.registerTool('audit_n8n_workflow', {
        description: 'Audit an n8n workflow JSON for reliability risks: missing retry-on-fail, webhooks without DLQ/idempotency, hardcoded secrets, infinite loop risks, and missing error triggers. Returns structured findings, reliability score, and ROI recommendation.',
        inputSchema: {
            workflow: z.union([z.string().min(1), z.object({}).passthrough()]).describe('n8n workflow JSON object or string')
        }
    }, async ({ workflow }) => {
        const workflowStr = typeof workflow === 'string' ? workflow : JSON.stringify(workflow);
        if (workflowStr.length > 1048576) {
            throw new Error('Workflow input exceeds 1MB size limit');
        }
        return billAndReturn('n8n-workflow-audit', auditN8nWorkflow(workflow));
    });
    return server;
}

export async function startServer() {
    try {
        await Actor.init();
    } catch (error) {
        console.error('Actor.init() failed:', error);
        process.exitCode = 1;
        throw error;
    }
    const port = Number(process.env.ACTOR_WEB_SERVER_PORT ?? 3000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid ACTOR_WEB_SERVER_PORT');
    const httpServer = http.createServer(async (req, res) => {
        if (req.url === '/health' && req.method === 'GET') {
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end('{"status":"ok"}');
            return;
        }
        if (req.url !== '/mcp') {
            res.writeHead(404).end();
            return;
        }
        if (req.method !== 'POST') {
            res.writeHead(405, { Allow: 'POST' }).end();
            return;
        }
        if (Number(req.headers['content-length'] ?? 0) > 128000) {
            res.writeHead(413).end();
            return;
        }
        const mcp = createMcpServer();
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
        try {
            await mcp.connect(transport);
            await transport.handleRequest(req, res);
        } catch (error) {
            console.error('MCP request failed:', error);
            if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"Internal server error"}');
        } finally {
            await Promise.allSettled([transport.close(), mcp.close()]);
        }
    });
    httpServer.requestTimeout = 30000;
    await new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, '0.0.0.0', resolve);
    });
    console.log(`n8n Reliability Auditor listening on port ${port}`);
    const shutdown = async () => {
        try {
            await httpServer.close();
            await Actor.exit();
        } catch (error) {
            console.error('Shutdown error:', error);
        }
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
    return httpServer;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    startServer().catch((error) => { console.error(error); process.exitCode = 1; });
}