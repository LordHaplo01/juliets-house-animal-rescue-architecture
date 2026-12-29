const apiUrl = JSON.parse(document.querySelector('#laundry-config').textContent).apiUrl;
const message = document.querySelector('#message');
let access = null;
let refreshing = false;
async function api(payload) {
  const response = await fetch(apiUrl, { method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), redirect: 'error' });
  let data;
  try { data = await response.json(); }
  catch { throw new Error('Sign in through the protected development route, then retry.'); }
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
function node(tag, cls, text) {
  const element = document.createElement(tag);
  if (cls) element.className = cls;
  if (text !== undefined) element.textContent = text;
  return element;
}
function notice(text, bad = false) {
  message.textContent = text;
  message.className = 'status show ' + (bad ? 'error' : 'success');
}
function coverage(item) {
  return `Coverage ${item.activeCommitments} / ${item.task.minimumCoverage} minimum; ${item.availablePositions} available; ${item.task.status}`;
}
function action(label, cls, confirmation, payload, success) {
  const button = node('button', cls, label);
  button.type = 'button';
  button.addEventListener('click', async () => {
    if (button.disabled || !confirm(confirmation)) return;
    button.disabled = true;
    try {
      const result = await api(payload);
      notice(success + (result.notificationRequired ? ' Volunteer notification is still required; no message was sent.' : ''));
      await refresh();
    } catch (error) {
      notice(error.message, true);
      // A capacity conflict or duplicate claim must refresh stale task cards.
      await refresh();
    } finally { button.disabled = false; }
  });
  return button;
}
async function refresh() {
  if (!access || refreshing) return;
  refreshing = true;
  try {
    if (access.laundryEligible) {
      const result = await api({ operation: 'list_available' });
      if (!Array.isArray(result.tasks)) throw new Error('Task list response is invalid');
      const target = document.querySelector('#available');
      target.replaceChildren();
      if (!result.tasks.length) target.append(node('p', 'empty', 'No eligible open Laundry Tasks have available positions.'));
      for (const item of result.tasks) {
        const card = node('article', 'card');
        card.append(node('h3', '', item.task.description), node('p', 'meta', coverage(item)));
        if (access.canCommit && item.task.status === 'open' && item.availablePositions > 0) {
          card.append(action('Claim Task', 'primary', 'Confirm that you are accepting responsibility for this Laundry Task?',
            { operation: 'confirm_commitment', taskId: item.task.id, confirmed: true }, 'Commitment accepted.'));
        }
        target.append(card);
      }
    }
    if (access.canView) {
      const result = await api({ operation: 'my_commitments' });
      if (!Array.isArray(result.commitments)) throw new Error('Commitment history response is invalid');
      const target = document.querySelector('#mine');
      target.replaceChildren();
      if (!result.commitments.length) target.append(node('p', 'empty', 'No Laundry Commitments yet.'));
      for (const item of result.commitments) {
        const card = node('article', 'card');
        card.append(node('h3', '', item.status === 'active' ? 'Accepted Commitment' : 'Withdrawn Commitment'),
          node('p', 'meta', `${item.taskId}; ${item.status}; accepted ${new Date(item.createdAt).toLocaleString()}`));
        if (item.withdrawnAt) card.append(node('p', 'meta', `Withdrawn ${new Date(item.withdrawnAt).toLocaleString()}`));
        if (item.status === 'active' && access.canWithdraw) {
          card.append(action('Withdraw', 'danger', 'Confirm withdrawal of your responsibility for this Task?',
            { operation: 'withdraw_commitment', commitmentId: item.id, confirmed: true }, 'Commitment withdrawn.'));
        }
        target.append(card);
      }
    }
    if (access.canCoordinate) await refreshCoordinator();
  } catch (error) { notice(error.message, true); }
  finally { refreshing = false; }
}
async function refreshCoordinator() {
  const result = await api({ operation: 'coordinator_tasks' });
  if (!Array.isArray(result.tasks)) throw new Error('Coordinator response is invalid');
  const target = document.querySelector('#coordinator');
  target.replaceChildren();
  if (!result.tasks.length) target.append(node('p', 'empty', 'No Laundry Tasks yet.'));
  for (const item of result.tasks) {
    const card = node('article', 'card');
    card.append(node('h3', '', item.task.description), node('p', 'meta', coverage(item)));
    if (!item.commitments.length) card.append(node('p', 'empty', 'No Commitments.'));
    for (const person of item.commitments) {
      card.append(node('p', 'meta', `${person.volunteerName}: ${person.status}; accepted by ${person.committedByName} on ${new Date(person.createdAt).toLocaleString()}`
        + (person.withdrawnAt ? `; withdrawn ${new Date(person.withdrawnAt).toLocaleString()}` : '')));
    }
    if (item.task.status === 'open') {
      const actions = node('div', 'actions');
      for (const [operation, label] of [['close_task', 'Close Task'], ['cancel_task', 'Cancel Task']]) {
        actions.append(action(label, operation === 'cancel_task' ? 'danger' : 'secondary',
          `Confirm ${label.toLowerCase()}? Existing Commitment history will be retained.`,
          { operation, taskId: item.task.id }, `${label} saved. This does not verify work completion.`));
      }
      card.append(actions);
    }
    target.append(card);
  }
}
document.querySelector('#refresh').addEventListener('click', refresh);
document.querySelector('#create-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  if (button.disabled) return;
  const values = new FormData(form);
  const description = String(values.get('description') || '').trim();
  const minimumCoverage = Number(values.get('minimumCoverage'));
  const capacity = Number(values.get('capacity'));
  if (!description || !Number.isSafeInteger(minimumCoverage) || minimumCoverage < 1
      || !Number.isSafeInteger(capacity) || capacity < minimumCoverage || capacity > 2147483647) {
    notice('Enter a description, a positive minimum coverage, and capacity at least that minimum.', true);
    return;
  }
  button.disabled = true;
  try {
    await api({ operation: 'create_laundry_task', description, minimumCoverage, capacity });
    form.reset();
    notice('Laundry Task created. It remains open until manually closed or canceled.');
    await refresh();
  } catch (error) { notice(error.message, true); }
  finally { button.disabled = false; }
});
async function start() {
  try {
    const result = await api({ operation: 'bootstrap' });
    if (!result || typeof result.displayName !== 'string') throw new Error('Platform access response is invalid');
    // Earlier SQL bootstrap responses omit canView, but successful bootstrap
    // itself requires can_view_tasks. An explicit false still remains false.
    access = { ...result, canView: result.canView === undefined ? true : result.canView === true };
    document.querySelector('#welcome').textContent = 'Welcome, ' + access.displayName;
    document.querySelector('#identity').textContent = 'Identity and permissions were resolved by the authenticated Business Service.';
    for (const [selector, visible] of [['#create-panel', access.canCreateLaundry], ['#available-panel', access.laundryEligible],
      ['#my-panel', access.canView], ['#coordinator-panel', access.canCoordinate]]) {
      document.querySelector(selector).hidden = !visible;
    }
    await refresh();
  } catch (error) {
    document.querySelector('#welcome').textContent = 'Platform access unavailable';
    notice(error.message, true);
  }
}
start();
