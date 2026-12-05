const money = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

function parseWorkflow(input) {
    if (typeof input === 'string') {
        try {
            return JSON.parse(input);
        } catch (error) {
            throw new Error(`Invalid JSON workflow: ${error.message}`);
        }
    }
    if (typeof input === 'object' && input !== null) {
        return input;
    }
    throw new Error('Workflow must be a JSON object or string');
}

function findNodes(workflow, typeFilter) {
    const nodes = workflow.nodes ?? [];
    if (typeFilter) {
        return nodes.filter((node) => node.type === typeFilter || node.type?.startsWith(typeFilter + '.'));
    }
    return nodes;
}

function findConnections(workflow, sourceNodeId) {
    const connections = workflow.connections ?? {};
    return connections[sourceNodeId] ?? {};
}

function hasRetryOnFail(node) {
    const settings = node.settings ?? {};
    return settings.retryOnFail === true || settings.retryOnFail === 'true';
}

function getRetrySettings(node) {
    const settings = node.settings ?? {};
    return {
        retryOnFail: settings.retryOnFail === true || settings.retryOnFail === 'true',
        maxRetries: Number(settings.maxRetries ?? 0),
        retryInterval: Number(settings.retryInterval ?? 0)
    };
}

function isWebhookNode(node) {
    return node.type === 'n8n-nodes-base.webhook' ||
        node.type === 'n8n-nodes-base.webhookTrigger' ||
        node.type?.includes('webhook');
}

function hasDlqOrIdempotency(node) {
    const settings = node.settings ?? {};
    const parameters = node.parameters ?? {};
    return settings.enableDlq === true ||
        parameters.idempotencyKey !== undefined ||
        parameters.dlqQueue !== undefined;
}

export function findHardcodedSecrets(node) {
    const secrets = [];
    const credentials = node.credentials ?? {};
    const parameters = node.parameters ?? {};

    const secretPatterns = [
        { key: 'apiKey', pattern: /^[A-Za-z0-9_-]{20,}$/ },
        { key: 'accessToken', pattern: /^[A-Za-z0-9_-]{20,}$/ },
        { key: 'secret', pattern: /^[A-Za-z0-9_-]{20,}$/ },
        { key: 'password', pattern: /^[A-Za-z0-9_-]{20,}$/ },
        { key: 'token', pattern: /^[A-Za-z0-9_-]{20,}$/ }
    ];

    function checkValue(path, value) {
        if (typeof value === 'string' && value.length > 0) {
            const keyName = path.split('.').pop() ?? '';
            for (const { key, pattern } of secretPatterns) {
                if (keyName.toLowerCase().includes(key.toLowerCase()) && pattern.test(value)) {
                    secrets.push({ path, value: value.slice(0, 4) + '****' });
                    break;
                }
            }
        }
    }

    function traverse(obj, prefix = '') {
        for (const [key, value] of Object.entries(obj)) {
            const path = prefix ? `${prefix}.${key}` : key;
            if (value && typeof value === 'object' && !Array.isArray(value)) {
                traverse(value, path);
            } else {
                checkValue(path, value);
            }
        }
    }

    traverse({ ...credentials, ...parameters });
    return secrets;
}

export function detectInfiniteLoopRisk(workflow) {
    const nodes = workflow.nodes ?? [];
    const connections = workflow.connections ?? {};
    const risks = [];

    function getConnections(nodeId) {
        const nodeConnections = connections[nodeId] ?? {};
        const conns = [];
        for (const output of Object.values(nodeConnections)) {
            for (const connArray of output ?? []) {
                for (const conn of connArray ?? []) {
                    conns.push(conn);
                }
            }
        }
        return conns;
    }

    for (const node of nodes) {
        for (const conn of getConnections(node.id)) {
            if (conn.node === node.id) {
                risks.push({
                    nodeId: node.id,
                    nodeName: node.name,
                    type: 'self_reference',
                    description: 'Node connects to itself creating potential infinite loop'
                });
            }
        }
    }

    function checkCycles(nodeId, path = [], visitedInPath = new Set()) {
        if (visitedInPath.has(nodeId)) {
            return;
        }
        visitedInPath.add(nodeId);
        const newPath = [...path, nodeId];
        for (const conn of getConnections(nodeId)) {
            if (visitedInPath.has(conn.node)) {
                risks.push({
                    nodeId: conn.node,
                    nodeName: nodes.find(n => n.id === conn.node)?.name ?? conn.node,
                    type: 'cycle_detected',
                    description: `Cycle detected: ${newPath.join(' -> ')} -> ${conn.node}`
                });
            } else {
                checkCycles(conn.node, newPath, new Set(visitedInPath));
            }
        }
    }

    for (const node of nodes) {
        checkCycles(node.id);
    }

    return risks;
}

function hasErrorTrigger(workflow) {
    const nodes = workflow.nodes ?? [];
    return nodes.some((node) =>
        node.type === 'n8n-nodes-base.errorTrigger' ||
        node.type === 'n8n-nodes-base.errorTriggerNode'
    );
}

export function getNodeTypeCategory(node) {
    const type = node.type ?? '';
    if (type.includes('httpRequest') || type.includes('webhook')) return 'external_call';
    if (type.includes('database') || type.includes('sql') || type.includes('postgres') || type.includes('mysql')) return 'database';
    if (type.includes('function') || type.includes('code')) return 'custom_code';
    if (type.includes('if') || type.includes('switch') || type.includes('merge')) return 'logic';
    if (type.includes('start') || type.includes('errorTrigger') || (type.includes('trigger') && !type.includes('webhook'))) return 'trigger';
    return 'other';
}

function calculateReliabilityScore(findings) {
    const deductions = {
        missing_retry: 15,
        webhook_no_dlq: 20,
        hardcoded_secret: 25,
        infinite_loop_risk: 30,
        missing_error_trigger: 15
    };

    let score = 100;
    for (const finding of findings) {
        score -= deductions[finding.category] ?? 10;
    }
    return Math.max(0, score);
}

function generateRoiRecommendation(score, findings) {
    const hasCritical = findings.some(f => ['hardcoded_secret', 'infinite_loop_risk'].includes(f.category));
    const hasHigh = findings.some(f => ['webhook_no_dlq', 'missing_error_trigger'].includes(f.category));

    const webhookIssues = findings.filter(f => f.category === 'webhook_no_dlq').length;
    const retryIssues = findings.filter(f => f.category === 'missing_retry').length;

    let recommendation = {
        reliabilityScore: score,
        riskLevel: score >= 80 ? 'low' : score >= 50 ? 'medium' : 'high',
        crossSell: null,
        estimatedMonthlyLossUsd: 0,
        reasoning: []
    };

    if (hasCritical) {
        recommendation.reasoning.push('Critical reliability risks detected requiring immediate attention');
        recommendation.estimatedMonthlyLossUsd += 500;
    }
    if (hasHigh) {
        recommendation.reasoning.push('High-impact reliability gaps in webhook handling and error recovery');
        recommendation.estimatedMonthlyLossUsd += 200 * webhookIssues;
    }
    if (retryIssues > 0) {
        recommendation.reasoning.push(`${retryIssues} node(s) lack retry-on-fail, risking silent failures`);
        recommendation.estimatedMonthlyLossUsd += 100 * retryIssues;
    }

    if (webhookIssues > 0 || hasHigh) {
        recommendation.crossSell = {
            product: 'Webhook DLQ Shield',
            tiers: [
                { name: 'Self-serve Template', priceUsd: 99, description: 'Pre-built n8n workflow template with DLQ queue, idempotency keys, and auto-replay logic' },
                { name: 'Done-For-You Implementation', priceUsd: 499, description: 'Custom setup in your n8n instance with testing, monitoring, and 30-day support' }
            ],
            recommendedTier: webhookIssues > 2 ? 'Done-For-You Implementation' : 'Self-serve Template',
            reasoning: `${webhookIssues} webhook(s) without DLQ/idempotency protection`
        };
    }

    return recommendation;
}

export function auditN8nWorkflow(workflowInput) {
    const workflow = parseWorkflow(workflowInput);
    const findings = [];
    const add = (category, severity, deduction, evidence, remediation, nodeId, nodeName, riskType) =>
        findings.push({ category, severity, deduction, evidence, remediation, nodeId, nodeName, type: riskType });

    const nodes = workflow.nodes ?? [];

    for (const node of nodes) {
        const retrySettings = getRetrySettings(node);
        const category = getNodeTypeCategory(node);

        if (!retrySettings.retryOnFail && category !== 'logic' && category !== 'trigger') {
            add('missing_retry', 'medium', 15,
                `Node "${node.name}" (${node.type}) has retryOnFail disabled`,
                `Enable retryOnFail with maxRetries=3 and retryInterval=1000 in node settings`,
                node.id, node.name);
        }

        if (isWebhookNode(node) && !hasDlqOrIdempotency(node)) {
            add('webhook_no_dlq', 'high', 20,
                `Webhook node "${node.name}" lacks DLQ/idempotency configuration`,
                `Add DLQ queue (n8n queue mode) and idempotencyKey parameter; enable "Continue On Fail" with error workflow`,
                node.id, node.name);
        }

        const secrets = findHardcodedSecrets(node);
        for (const secret of secrets) {
            add('hardcoded_secret', 'critical', 25,
                `Hardcoded secret detected at ${secret.path}: ${secret.value}`,
                `Move to n8n credentials store or environment variables; reference via {{ \$credentials.* }} or {{ \$env.* }}`,
                node.id, node.name);
        }
    }

    const loopRisks = detectInfiniteLoopRisk(workflow);
    for (const risk of loopRisks) {
        add('infinite_loop_risk', 'critical', 30,
            risk.description,
            `Add IF/Switch node to break cycle; use "Run Once" mode for trigger nodes; set max execution time`,
            risk.nodeId, risk.nodeName, risk.type);
    }

    if (!hasErrorTrigger(workflow)) {
        add('missing_error_trigger', 'high', 15,
            'No Error Trigger node found in workflow',
            'Add Error Trigger node connected to notification (Slack/Email) and logging workflow',
            null, 'workflow_root');
    }

    const score = calculateReliabilityScore(findings);
    const roi = generateRoiRecommendation(score, findings);

    return {
        workflowName: workflow.name ?? 'unnamed',
        nodeCount: nodes.length,
        reliabilityScore: score,
        scoreMax: 100,
        findings,
        remediationSummary: findings.map((item) => item.remediation),
        roiRecommendation: roi,
        limitations: [
            'Static analysis of workflow JSON only; no live execution testing.',
            'Credentials referenced by name are not resolved; only hardcoded values in parameters are detected.',
            'Cycle detection may report false positives for intentional feedback loops with conditional breaks.',
            'Review remediation steps against your n8n version and queue mode configuration before applying.'
        ]
    };
}