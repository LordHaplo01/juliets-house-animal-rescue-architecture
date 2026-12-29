const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'laundry-client.js'), 'utf8');
class Element {
  constructor(tag = 'div') { this.tag = tag; this.children = []; this.events = {}; this.disabled = false; }
  append(...children) { this.children.push(...children); }
  replaceChildren() { this.children = []; }
  addEventListener(name, callback) { this.events[name] = callback; }
  querySelector() { return this.button; }
  reset() { this.wasReset = true; }
}
async function browser(coordinator) {
  const selectors = new Map();
  const element = (id) => {
    if (!selectors.has(id)) selectors.set(id, new Element());
    return selectors.get(id);
  };
  element('#laundry-config').textContent = JSON.stringify({ apiUrl: 'https://example.test/webhook/jh-task-coordination-dev/api' });
  element('#create-form').button = new Element('button');
  const calls = [];
  const task = { task: {id:'11111111-1111-4111-8111-111111111111',description:'<img src=x onerror=alert(1)>',minimumCoverage:1,status:'open'}, activeCommitments:0, availablePositions:1, commitments:[] };
  const context = {
    document: { querySelector: element, createElement: (tag) => new Element(tag) },
    Date, Number, String, JSON, Array, Error,
    FormData: class { get(name) {return {description:'Laundry test',minimumCoverage:'1',capacity:'2'}[name];} },
    confirm: () => false,
    fetch: async (url, options) => {
      assert.equal(url, 'https://example.test/webhook/jh-task-coordination-dev/api');
      assert.equal(options.credentials, 'include');
      const request = JSON.parse(options.body); calls.push(request);
      assert.equal(request.authentikUid, undefined);
      let response = {};
      if (request.operation === 'bootstrap') response = {displayName:'Synthetic account',canCommit:!coordinator,canWithdraw:!coordinator,canCreateLaundry:coordinator,canCoordinate:coordinator,laundryEligible:!coordinator};
      if (request.operation === 'list_available' || request.operation === 'coordinator_tasks') response = {tasks:[task]};
      if (request.operation === 'my_commitments') response = {commitments:[{id:'22222222-2222-4222-8222-222222222222',taskId:task.task.id,status:'active',createdAt:'2026-10-15T01:00:00Z'}]};
      return {ok:true,status:200,json:async()=>response};
    },
  };
  await vm.runInNewContext(source, context);
  return {element, calls, context};
}
(async () => {
  const volunteer = await browser(false);
  assert.equal(volunteer.element('#my-panel').hidden, false, 'successful older bootstrap must show history');
  assert.equal(volunteer.element('#coordinator-panel').hidden, true);
  const card = volunteer.element('#available').children[0];
  assert.equal(card.children[0].textContent, '<img src=x onerror=alert(1)>', 'task text must stay textContent');
  const claim = card.children.find(e=>e.tag==='button');
  await claim.events.click();
  assert.equal(volunteer.calls.filter(c=>c.operation==='confirm_commitment').length,0,'cancelled confirmation must not claim');
  volunteer.context.confirm = () => true;
  await claim.events.click();
  assert.equal(volunteer.calls.find(c=>c.operation==='confirm_commitment').confirmed,true);
  const withdraw=volunteer.element('#mine').children[0].children.find(e=>e.tag==='button');
  await withdraw.events.click();
  assert.equal(volunteer.calls.find(c=>c.operation==='withdraw_commitment').confirmed,true);
  const coordinator=await browser(true);
  assert.equal(coordinator.element('#coordinator-panel').hidden,false);
  assert.equal(coordinator.element('#available-panel').hidden,true);
  coordinator.context.confirm=()=>true;
  const actions=coordinator.element('#coordinator').children[0].children.find(e=>e.className==='actions');
  await actions.children[0].events.click();
  await actions.children[1].events.click();
  assert.ok(coordinator.calls.some(c=>c.operation==='close_task'));
  assert.ok(coordinator.calls.some(c=>c.operation==='cancel_task'));
  const form=coordinator.element('#create-form');
  await form.events.submit({preventDefault(){},currentTarget:form});
  assert.deepEqual(coordinator.calls.find(c=>c.operation==='create_laundry_task'),{operation:'create_laundry_task',description:'Laundry test',minimumCoverage:1,capacity:2});
  assert.equal(form.wasReset,true);
  console.log('Browser logic checks passed: visibility, safe rendering, explicit confirmations, creation, withdrawal and coordinator operation mappings.');
})().catch(error=>{console.error(error);process.exitCode=1;});
