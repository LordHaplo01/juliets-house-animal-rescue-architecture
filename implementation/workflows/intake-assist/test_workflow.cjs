// Checks the workflow file without n8n, a network, or a model: node test_workflow.cjs
const assert = require('node:assert/strict');
const workflow = require('./intake-assistant.json');

const node = (name) => workflow.nodes.find((item) => item.name === name);
const run = (name, json, others = {}) =>
  new Function('$input', '$', node(name).parameters.jsCode)({ first: () => ({ json }) }, (other) => ({ first: () => ({ json: others[other] }) }))[0].json;

// It requires the secret, keeps nothing, and can only answer.
assert.equal(node('Intake Description').parameters.authentication, 'headerAuth');
assert.equal(workflow.active, false);
for (const [name, value] of Object.entries({ saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none', saveManualExecutions: false, saveExecutionProgress: false })) {
  assert.equal(workflow.settings[name], value, name);
}
assert.deepEqual([...new Set(workflow.nodes.map((item) => item.type.split('.').at(-1)))].sort(), [
  'chainLlm', 'code', 'if', 'lmChatOllama', 'outputParserStructured', 'respondToWebhook', 'webhook'
]);
for (const { credentials = {} } of workflow.nodes) for (const { id } of Object.values(credentials)) assert.equal(id, 'CHOOSE_AFTER_IMPORT');
for (const branches of Object.values(workflow.connections)) for (const list of Object.values(branches).flat()) for (const next of list) assert.ok(node(next.node), next.node);

const blank = { species: '', age: '', sex: '', breed: '', markings: '', condition: '', behavior: '', notes: '' };
const check = (body) => run('Check the Request', { body });
const animals = [{ number: 1, removed: false, ...blank }, { number: 2, removed: false, ...blank, species: 'kitten', markings: 'black' }, { number: 3, removed: true, ...blank, species: 'dog' }];
const request = check({ description: ' Two {kittens} ', animals });
assert.deepEqual(request, { ok: true, numbers: [1, 2, 3], known: 'Animal 2. species: kitten; markings: black\nAnimal 3 (removed by the person). species: dog', description: 'Two (kittens)' });
assert.equal(check({ description: 'é'.repeat(4000), animals: [] }).known, 'None yet');
for (const body of [undefined, 'text', {}, { description: ' ', animals: [] }, { description: 'x'.repeat(4001), animals: [] }, { description: 'x' }, { description: 'x', animals: [{ number: 1 }] }]) {
  assert.equal(check(body).ok, false);
}

const shape = (output) => run('Shape the Draft', { output }, { 'Check the Request': request });
const empty = { where: null, when: null, date: null, notes: null };
const none = Object.fromEntries(Object.keys(blank).map((name) => [name, null]));
assert.deepEqual(
  shape({
    report: { where: ' Behind the barn ', when: 'this morning', date: '2026-02-30', notes: 'None' },
    animals: [{ number: 2, species: 'kitten', sex: 'Unknown', breed: 'Unknown' }, { number: 2, sex: 'Female' }, { number: 9, extra: 'x' }]
  }),
  {
    report: { ...empty, where: 'Behind the barn', when: 'this morning' },
    animals: [{ ...none, number: 2, species: 'kitten' }, { ...none, number: null, sex: 'female' }, { ...none, number: null }]
  }
);
assert.deepEqual(shape({ animals: [] }), { report: empty, animals: [] });
assert.equal(shape({ report: { date: '2026-03-04' }, animals: [] }).report.date, '2026-03-04');
for (const output of [undefined, 'text', {}]) assert.throws(() => shape(output));

// The instructions, the animals, and the description all reach the model.
const text = new Function('$json', `return ${node('Draft the Form').parameters.text.slice(3, -2)}`)(request);
assert.match(text, /Never guess[\s\S]*Animal 2\.[\s\S]*DESCRIPTION:\nTwo \(kittens\)$/);
assert.doesNotMatch(text, /[{}]/);
console.log('The intake assistant workflow is ready to import.');
