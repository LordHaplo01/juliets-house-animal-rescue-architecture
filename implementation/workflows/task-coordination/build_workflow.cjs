// Rebuild the reviewable JSON from workflow-only source files. No network or SQL.
const fs = require('node:fs');
const path = require('node:path');
const sourcePath = path.join(__dirname, 'JH_TASK_Coordination_Laundry_DEV.json');
const workflow = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
const node = (name) => workflow.nodes.find((item) => item.name === name);
const read = (filename) => fs.readFileSync(path.join(__dirname, filename), 'utf8');
node('Build Mobile Laundry Experience').parameters.jsCode = `const incoming = $input.first().json || {};
const headers = incoming.headers || {};
const keys = Object.keys(headers).filter(key => key.toLowerCase() === 'x-authentik-uid');
const uid = keys.length === 1 ? headers[keys[0]] : null;
if (typeof uid !== 'string' || !uid.trim() || /[\\r\\n,]/.test(uid)) {
  return [{json:{statusCode:401,html:'<!doctype html><html lang="en"><meta charset="utf-8"><title>Authentication required</title><p>Sign in through the protected route to continue.</p></html>'}}];
}
const host = typeof headers.host === 'string' ? headers.host.toLowerCase() : '';
const platformHost = host === 'juliets-house.michaelramon.net';
const pageUrl = typeof incoming.webhookUrl === 'string' && incoming.webhookUrl
  ? incoming.webhookUrl : 'https://n8n.michaelramon.net/webhook/jh-task-coordination-dev';
if (!platformHost && !pageUrl.startsWith('https://')) return [{json:{statusCode:503,html:'Protected development webhook URL is unavailable'}}];
const config = JSON.stringify({apiUrl:platformHost ? '/api' : pageUrl.replace(/\\/$/,'')+'/api'}).replace(/</g,'\\u003c');
const html = ${JSON.stringify(read('laundry.html').replace('<!-- LAUNDRY_CLIENT -->', '<script>\n' + read('laundry-client.js') + '\n</script>'))}.replace('__LAUNDRY_CONFIG__', config);
return [{ json: { statusCode: 200, html } }];`;
node('Respond with Laundry Experience').parameters.options.responseCode = '={{ $json.statusCode }}';
node('Extract Authentik Identity and Request').parameters.jsCode = read('validate-request.js');
node('Format Business Service Response').parameters.jsCode = read('format-response.js');
const database = node('Call Transactional Task Coordination Service');
database.parameters.resource = 'database';
database.parameters.options = {
  queryReplacement: "={{ [$('Extract Authentik Identity and Request').first().json.authentikUid, JSON.stringify($('Extract Authentik Identity and Request').first().json.payload)] }}",
  queryBatching: 'single', connectionTimeout: 10,
};
database.onError = 'continueRegularOutput';
delete database.credentials;
database.notes = 'Uses the owner-approved existing Postgres account. Business rules and atomic state transitions remain in task_coordination.handle_request; connection errors become safe HTTP 503 responses.';
for (const trigger of workflow.nodes.filter(n => n.type === 'n8n-nodes-base.webhook')) {
  trigger.notes = 'Requires Authentik forward-auth on this exact production AND test path. The proxy must overwrite client identity headers and direct backend access must not bypass it. Do not activate until verified.';
}
const routeName = 'Request Ready for Business Service?';
if (!node(routeName)) workflow.nodes.push({
  id: 'd3d952b6-d8db-4e1a-a995-3c62bb5be8d7', name: routeName,
  type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [-400, 160],
  parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
    conditions: [{ id: 'request-valid', leftValue: '={{ $json.canQuery }}', rightValue: true,
      operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' }, options: {} },
});
const edge = (target) => ({ node: target, type: 'main', index: 0 });
workflow.connections['Extract Authentik Identity and Request'] = { main: [[edge(routeName)]] };
workflow.connections[routeName] = { main: [[edge(database.name)], [edge('Respond with Business Service Outcome')]] };
workflow.active = false;
workflow.id = 'aQkn3BUCPchFR7Ol';
workflow.meta = { templateCredsSetupCompleted: false };
fs.writeFileSync(sourcePath, JSON.stringify(workflow, null, 2) + '\n');
