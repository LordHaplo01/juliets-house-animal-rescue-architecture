const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const workflowPath = path.join(__dirname, 'JH_TASK_Coordination_Laundry_DEV.json');
const workflow = JSON.parse(fs.readFileSync(workflowPath, 'utf8'));
const nodeByName = new Map(workflow.nodes.map((node) => [node.name, node]));

assert.equal(
  workflow.active,
  false,
  'local source export keeps its inactive flag; this does not describe deployed publication state'
);
assert.ok(
  workflow.nodes.every((node) => !node.credentials),
  'public workflow source must not contain exported credential references'
);
assert.equal(workflow.nodes.filter((node) => node.type === 'n8n-nodes-base.webhook').length, 2);
assert.deepEqual(
  workflow.nodes
    .filter((node) => node.type === 'n8n-nodes-base.webhook')
    .map((node) => node.parameters.path),
  ['jh-task-coordination-dev', 'jh-task-coordination-dev/api']
);

for (const [source, branches] of Object.entries(workflow.connections)) {
  assert.ok(nodeByName.has(source), `connection source ${source} must exist`);
  for (const branch of branches.main || []) {
    for (const edge of branch) {
      assert.ok(nodeByName.has(edge.node), `connection target ${edge.node} must exist`);
    }
  }
}

for (const node of workflow.nodes.filter((item) => item.type === 'n8n-nodes-base.code')) {
  new vm.Script(`(function () {\n${node.parameters.jsCode}\n})`);
}

const identityNode = nodeByName.get('Extract Authentik Identity and Request');
const runIdentityNode = (request) => new Function(
  '$input',
  identityNode.parameters.jsCode
)({
  first: () => ({ json: request })
});
const extracted = runIdentityNode({
  headers: { 'X-authentik-uid': 'trusted-development-uid', 'content-type': 'application/json' },
  body: { operation: 'bootstrap', authentikUid: 'untrusted-body-uid' }
})[0].json;
assert.equal(extracted.authentikUid, 'trusted-development-uid');
assert.equal(extracted.payload.authentikUid, undefined);
assert.equal(extracted.canQuery, true);
assert.equal(
  runIdentityNode({ headers: {}, body: { operation: 'bootstrap' } })[0].json.statusCode,
  401,
  'missing proxy identity must remain unauthenticated'
);

const pageNode = nodeByName.get('Build Mobile Laundry Experience');
const html = new Function('$input', pageNode.parameters.jsCode)({
  first: () => ({ json: {headers:{'x-authentik-uid':'synthetic-uid'},webhookUrl:'https://example.test/webhook/jh-task-coordination-dev'} })
})[0].json.html;
const scriptStart = html.indexOf('<script>') + '<script>'.length;
const scriptEnd = html.lastIndexOf('</script>');
assert.ok(scriptStart >= 9 && scriptEnd > scriptStart, 'page must contain its interface script');
new vm.Script(html.slice(scriptStart, scriptEnd));

assert.equal(new Function('$input', pageNode.parameters.jsCode)({first:()=>({json:{}})})[0].json.statusCode, 401);
assert.match(html, /https:\/\/example.test\/webhook\/jh-task-coordination-dev\/api/);
const platformHtml = new Function('$input', pageNode.parameters.jsCode)({
  first: () => ({ json: {headers:{'x-authentik-uid':'synthetic-uid',host:'juliets-house.michaelramon.net'},webhookUrl:'https://n8n.michaelramon.net/webhook/jh-task-coordination-dev'} })
})[0].json.html;
assert.match(platformHtml, /"apiUrl":"\/api"/, 'platform page must use the same-origin API');
assert.doesNotMatch(platformHtml, /n8n\.michaelramon\.net/, 'platform page must not depend on the n8n hostname');
const platformHtmlWithoutWebhookUrl = new Function('$input', pageNode.parameters.jsCode)({
  first: () => ({ json: {headers:{'x-authentik-uid':'synthetic-uid',host:'juliets-house.michaelramon.net'}} })
})[0].json.html;
assert.match(platformHtmlWithoutWebhookUrl, /"apiUrl":"\/api"/, 'platform page must not require n8n webhook URL metadata');
const headers = {'x-authentik-uid':'synthetic-uid','content-type':'application/json'};
const validate = (body, extra={}) => runIdentityNode({headers, body, ...extra})[0].json;
for (const body of [null, [], '{invalid', 5, {operation:'execute_sql'}]) assert.equal(validate(body).canQuery, false);
const taskId = '11111111-1111-4111-8111-111111111111';
for (const operation of ['bootstrap','list_available','my_commitments','coordinator_tasks','create_laundry_task','confirm_commitment','withdraw_commitment','close_task','cancel_task']) {
  const result=validate({operation,taskId,commitmentId:taskId,confirmed:true,description:'Laundry',minimumCoverage:1,capacity:2});
  assert.equal(result.canQuery,true,operation);
  assert.equal(result.payload.operation,operation);
}
for (const confirmed of [undefined,false,'true',1]) assert.equal(validate({operation:'confirm_commitment',taskId,confirmed}).statusCode,400);
assert.equal(validate({operation:'withdraw_commitment',commitmentId:'bad',confirmed:true}).statusCode,400);
assert.equal(validate({operation:'create_laundry_task',description:'Laundry',minimumCoverage:2,capacity:1}).statusCode,400);
assert.equal(validate({operation:'create_laundry_task',description:'Laundry',minimumCoverage:1,capacity:2.5}).statusCode,400);
assert.equal(validate({operation:'bootstrap'},{headers:{...headers,'sec-fetch-site':'cross-site'}}).statusCode,403);
assert.equal(validate({operation:'bootstrap'},{headers:{...headers,origin:'https://evil.test'},webhookUrl:'https://example.test/webhook/x'}).statusCode,403);
assert.equal(validate({operation:'bootstrap'},{headers:{...headers,origin:'https://example.test'},webhookUrl:'https://example.test/webhook/x'}).canQuery,true);
assert.equal(validate({operation:'bootstrap'},{headers:{...headers,origin:'https://n8n.michaelramon.net'}}).canQuery,true);
assert.equal(validate({operation:'bootstrap'},{headers:{...headers,host:'juliets-house.michaelramon.net',origin:'https://juliets-house.michaelramon.net'}}).canQuery,true);
assert.equal(validate({operation:'bootstrap'},{headers:{...headers,host:'juliets-house.michaelramon.net',origin:'https://evil.test'}}).statusCode,403);
assert.equal(validate({operation:'bootstrap'},{headers:{...headers,origin:'https://evil.test'}}).statusCode,403);
assert.equal(validate({operation:'bootstrap'},{headers:{...headers,'content-type':'text/plain'}}).statusCode,415);
const formatCode=nodeByName.get('Format Business Service Response').parameters.jsCode;
const format=(row)=>new Function('$input',formatCode)({first:()=>({json:row})})[0].json;
assert.deepEqual(format({result:{statusCode:201,body:{accepted:true}}}),{statusCode:201,body:{accepted:true}});
assert.equal(format({result:JSON.stringify({statusCode:409,body:{error:'Full'}})}).statusCode,409);
for(const result of [null,'not-json',{statusCode:302,body:{}},{statusCode:999,body:{}},{statusCode:200,body:[]}])assert.equal(format({result}).statusCode,502);
const safeError=format({error:{message:'password and SQL details'}});
assert.equal(safeError.statusCode,503);
assert.ok(!JSON.stringify(safeError).includes('password'));
assert.equal(format({result:{statusCode:500,body:{error:'sensitive SQL'}}}).statusCode,503);
assert.equal(nodeByName.get('Call Transactional Task Coordination Service').onError,'continueRegularOutput');
assert.equal(workflow.connections['Request Ready for Business Service?'].main[1][0].node,'Respond with Business Service Outcome');

const schema = fs.readFileSync(
  path.join(__dirname, '..', '..', 'database', 'task_coordination_schema.sql'),
  'utf8'
);
assert.match(schema, /current_database\(\) = :'expected_database'/);
assert.match(schema, /current_user = :'expected_role'/);
assert.doesNotMatch(schema, /nocodb_postgres|jh_task_coordination_n8n/);
assert.match(schema, /FOR UPDATE/);
assert.match(schema, /commitments_one_active_per_volunteer_and_task/);
assert.equal(
  (schema.match(/jsonb_typeof\(p_request->'confirmed'\) IS DISTINCT FROM 'boolean'/g) || []).length,
  2,
  'Commitment and withdrawal must both require an explicit boolean confirmation'
);
const smokeSql = fs.readFileSync(
  path.join(__dirname, '..', '..', 'database', 'test_task_coordination.sql'),
  'utf8'
);
assert.match(smokeSql, /current_database\(\) = :'expected_database'/);
assert.match(smokeSql, /current_user = :'expected_role'/);
assert.match(smokeSql, /ROLLBACK;\s*$/);
assert.doesNotMatch(smokeSql, /nocodb_postgres|jh_task_coordination_n8n/);

console.log('Laundry development workflow structural and identity-boundary checks passed.');
