import test from 'node:test';
import assert from 'node:assert/strict';
import { auditN8nWorkflow } from './logic.js';

const baseWorkflow = {
    name: 'Test Workflow',
    nodes: [
        { id: '1', name: 'Start', type: 'n8n-nodes-base.start', parameters: {}, settings: {} },
        { id: '2', name: 'HTTP Request', type: 'n8n-nodes-base.httpRequest', parameters: { url: 'https://api.example.com' }, settings: {} },
        { id: '3', name: 'Webhook', type: 'n8n-nodes-base.webhook', parameters: { path: 'test' }, settings: {} }
    ],
    connections: {
        '1': { main: [[{ node: '2', type: 'main', index: 0 }]] },
        '2': { main: [[{ node: '3', type: 'main', index: 0 }]] }
    }
};

test('Clean workflow passes with high score', () => {
    const cleanWorkflow = {
        name: 'Clean Workflow',
        nodes: [
            { id: '1', name: 'Start', type: 'n8n-nodes-base.start', parameters: {}, settings: { retryOnFail: true } },
            { id: '2', name: 'HTTP Request', type: 'n8n-nodes-base.httpRequest', parameters: { url: 'https://api.example.com' }, settings: { retryOnFail: true } },
            { id: '3', name: 'Webhook', type: 'n8n-nodes-base.webhook', parameters: { path: 'test' }, settings: { retryOnFail: true, enableDlq: true } },
            { id: '4', name: 'Error Trigger', type: 'n8n-nodes-base.errorTrigger', parameters: {}, settings: {} }
        ],
        connections: {
            '1': { main: [[{ node: '2', type: 'main', index: 0 }]] },
            '2': { main: [[{ node: '3', type: 'main', index: 0 }]] },
            '3': { main: [[{ node: '4', type: 'main', index: 0 }]] }
        }
    };

    const result = auditN8nWorkflow(cleanWorkflow);
    assert.ok(result.reliabilityScore >= 80);
    assert.equal(result.findings.length, 0);
});

test('Missing retry-on-fail flagged for external call nodes', () => {
    const result = auditN8nWorkflow(baseWorkflow);
    const retryFindings = result.findings.filter(f => f.category === 'missing_retry');
    assert.ok(retryFindings.length >= 1);
    assert.ok(retryFindings.some(f => f.nodeName === 'HTTP Request'));
});

test('Webhook without DLQ/idempotency flagged', () => {
    const result = auditN8nWorkflow(baseWorkflow);
    const webhookFindings = result.findings.filter(f => f.category === 'webhook_no_dlq');
    assert.equal(webhookFindings.length, 1);
    assert.equal(webhookFindings[0].nodeName, 'Webhook');
});

test('Hardcoded secrets detected in credentials and parameters', () => {
    const workflowWithSecrets = {
        ...baseWorkflow,
        nodes: [
            {
                id: '1',
                name: 'API Call',
                type: 'n8n-nodes-base.httpRequest',
                parameters: { url: 'https://api.example.com', apiKey: 'sk_' + 'live_' + 'dummy_test_1234567890abcdef' },
                credentials: { httpBasicAuth: { user: 'admin', password: 'supersecretpassword123' } },
                settings: {}
            }
        ],
        connections: {}
    };
    const result = auditN8nWorkflow(workflowWithSecrets);
    const secretFindings = result.findings.filter(f => f.category === 'hardcoded_secret');
    assert.ok(secretFindings.length >= 2);
});

test('Self-referencing node creates infinite loop risk', () => {
    const loopWorkflow = {
        name: 'Loop Workflow',
        nodes: [
            { id: '1', name: 'Process', type: 'n8n-nodes-base.function', parameters: { functionCode: 'return items;' }, settings: {} }
        ],
        connections: {
            '1': { main: [[{ node: '1', type: 'main', index: 0 }]] }
        }
    };
    const result = auditN8nWorkflow(loopWorkflow);
    const loopFindings = result.findings.filter(f => f.category === 'infinite_loop_risk');
    assert.ok(loopFindings.length >= 1);
    assert.ok(loopFindings.some(f => f.type === 'self_reference'));
});

test('Cycle detection finds multi-node cycles', () => {
    const cycleWorkflow = {
        name: 'Cycle Workflow',
        nodes: [
            { id: '1', name: 'Node A', type: 'n8n-nodes-base.function', parameters: {}, settings: {} },
            { id: '2', name: 'Node B', type: 'n8n-nodes-base.function', parameters: {}, settings: {} },
            { id: '3', name: 'Node C', type: 'n8n-nodes-base.function', parameters: {}, settings: {} }
        ],
        connections: {
            '1': { main: [[{ node: '2', type: 'main', index: 0 }]] },
            '2': { main: [[{ node: '3', type: 'main', index: 0 }]] },
            '3': { main: [[{ node: '1', type: 'main', index: 0 }]] }
        }
    };
    const result = auditN8nWorkflow(cycleWorkflow);
    const cycleFindings = result.findings.filter(f => f.category === 'infinite_loop_risk' && f.type === 'cycle_detected');
    assert.ok(cycleFindings.length >= 1);
});

test('Missing error trigger flagged', () => {
    const result = auditN8nWorkflow(baseWorkflow);
    const errorFindings = result.findings.filter(f => f.category === 'missing_error_trigger');
    assert.equal(errorFindings.length, 1);
});

test('Error trigger present passes check', () => {
    const workflowWithErrorTrigger = {
        ...baseWorkflow,
        nodes: [
            ...baseWorkflow.nodes,
            { id: '4', name: 'Error Handler', type: 'n8n-nodes-base.errorTrigger', parameters: {}, settings: {} }
        ],
        connections: {
            ...baseWorkflow.connections,
            '3': { main: [[{ node: '4', type: 'main', index: 0 }]] }
        }
    };
    const result = auditN8nWorkflow(workflowWithErrorTrigger);
    const errorFindings = result.findings.filter(f => f.category === 'missing_error_trigger');
    assert.equal(errorFindings.length, 0);
});

test('Accepts JSON string input', () => {
    const workflowString = JSON.stringify(baseWorkflow);
    const result = auditN8nWorkflow(workflowString);
    assert.ok(typeof result.reliabilityScore === 'number');
});

test('Rejects invalid input', () => {
    assert.throws(() => auditN8nWorkflow(null), /Workflow must be/);
    assert.throws(() => auditN8nWorkflow('not json'), /Invalid JSON/);
});

test('ROI recommendation includes cross-sell for webhook issues', () => {
    const result = auditN8nWorkflow(baseWorkflow);
    assert.ok(result.roiRecommendation);
    assert.ok(result.roiRecommendation.crossSell);
    assert.equal(result.roiRecommendation.crossSell.product, 'Webhook DLQ Shield');
    assert.ok(result.roiRecommendation.crossSell.tiers.length === 2);
    assert.ok(result.roiRecommendation.crossSell.tiers.some(t => t.priceUsd === 99));
    assert.ok(result.roiRecommendation.crossSell.tiers.some(t => t.priceUsd === 499));
});

test('Reliability score calculation bounds', () => {
    const terribleWorkflow = {
        name: 'Terrible',
        nodes: [
            { id: '1', name: 'Webhook', type: 'n8n-nodes-base.webhook', parameters: {}, settings: {} },
            { id: '2', name: 'Secret', type: 'n8n-nodes-base.httpRequest', parameters: { apiKey: 'sk_' + 'live_' + 'dummy_test_1234567890abcdef' }, settings: {} }
        ],
        connections: {
            '1': { main: [[{ node: '1', type: 'main', index: 0 }]] }
        }
    };
    const result = auditN8nWorkflow(terribleWorkflow);
    assert.ok(result.reliabilityScore >= 0);
    assert.ok(result.reliabilityScore <= 100);
    assert.equal(result.roiRecommendation.riskLevel, 'high');
});

test('Logic nodes (IF/Switch/Merge) not penalized for missing retry', () => {
    const logicWorkflow = {
        name: 'Logic Only',
        nodes: [
            { id: '1', name: 'IF', type: 'n8n-nodes-base.if', parameters: { conditions: {} }, settings: {} },
            { id: '2', name: 'Switch', type: 'n8n-nodes-base.switch', parameters: { rules: {} }, settings: {} },
            { id: '3', name: 'Merge', type: 'n8n-nodes-base.merge', parameters: { mode: 'append' }, settings: {} }
        ],
        connections: {}
    };
    const result = auditN8nWorkflow(logicWorkflow);
    const retryFindings = result.findings.filter(f => f.category === 'missing_retry');
    assert.equal(retryFindings.length, 0);
});

test('Detects self-loops and multi-node cycles in exported name-keyed n8n workflows', () => {
    const exportedWorkflow = {
        name: 'Exported n8n Loop',
        nodes: [
            { id: 'uuid-1', name: 'Fetch Page', type: 'n8n-nodes-base.httpRequest', parameters: {}, settings: { retryOnFail: true } },
            { id: 'uuid-2', name: 'Transform', type: 'n8n-nodes-base.code', parameters: {}, settings: {} },
            { id: 'uuid-3', name: 'Self Retry', type: 'n8n-nodes-base.httpRequest', parameters: {}, settings: { retryOnFail: true } },
        ],
        connections: {
            'Fetch Page': { main: [[{ node: 'Transform', type: 'main', index: 0 }]] },
            'Transform': { main: [[{ node: 'Fetch Page', type: 'main', index: 0 }]] },
            'Self Retry': { main: [[{ node: 'Self Retry', type: 'main', index: 0 }]] },
        }
    };
    const result = auditN8nWorkflow(exportedWorkflow);
    const loopFindings = result.findings.filter(f => f.category === 'infinite_loop_risk');
    assert.ok(loopFindings.length >= 2, `Expected at least 2 loop findings, got ${loopFindings.length}`);
});