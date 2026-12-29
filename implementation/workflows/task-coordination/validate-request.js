// Identity is accepted only from the trusted Authentik proxy header.
// The owner must protect both webhook routes and prevent direct-header spoofing.
const incoming = $input.first().json || {};
const headers = incoming.headers || {};
const header = (name) => {
  const keys = Object.keys(headers).filter((key) => key.toLowerCase() === name);
  return keys.length === 1 && typeof headers[keys[0]] === 'string' ? headers[keys[0]] : '';
};
const reject = (statusCode, error) => [{ json: { canQuery: false, statusCode, body: { error } } }];
const authentikUid = header('x-authentik-uid').trim();
if (!authentikUid || /[\r\n,]/.test(authentikUid)) return reject(401, 'Authenticated Authentik identity is required');
if (header('sec-fetch-site') === 'cross-site') return reject(403, 'Cross-site requests are not allowed');
const origin = header('origin');
if (origin) {
  const requestHost = header('host').toLowerCase();
  const expectedOrigin = requestHost === 'juliets-house.michaelramon.net'
    ? 'https://juliets-house.michaelramon.net'
    : typeof incoming.webhookUrl === 'string'
      ? incoming.webhookUrl.match(/^https?:\/\/[^/]+/)?.[0] : 'https://n8n.michaelramon.net';
  if (!expectedOrigin || origin !== expectedOrigin) return reject(403, 'Request origin is not allowed');
}
if (!/^application\/json(?:\s*;|$)/i.test(header('content-type'))) return reject(415, 'Content-Type must be application/json');
let request = incoming.body;
if (typeof request === 'string') {
  try { request = JSON.parse(request); }
  catch { return reject(400, 'Request body must be valid JSON'); }
}
if (!request || typeof request !== 'object' || Array.isArray(request)) return reject(400, 'Request body must be a JSON object');
const allowed = ['bootstrap', 'list_available', 'my_commitments', 'coordinator_tasks',
  'create_laundry_task', 'confirm_commitment', 'withdraw_commitment', 'close_task', 'cancel_task'];
if (!allowed.includes(request.operation)) return reject(400, 'Unsupported Task Coordination operation');
const payload = { operation: request.operation };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
if (['confirm_commitment', 'close_task', 'cancel_task'].includes(request.operation)) {
  if (typeof request.taskId !== 'string' || !uuid.test(request.taskId)) return reject(400, 'A valid Task identifier is required');
  payload.taskId = request.taskId;
}
if (request.operation === 'withdraw_commitment') {
  if (typeof request.commitmentId !== 'string' || !uuid.test(request.commitmentId)) return reject(400, 'A valid Commitment identifier is required');
  payload.commitmentId = request.commitmentId;
}
if (['confirm_commitment', 'withdraw_commitment'].includes(request.operation)) {
  if (request.confirmed !== true) return reject(400, 'Explicit confirmation is required');
  payload.confirmed = true;
}
if (request.operation === 'create_laundry_task') {
  if (typeof request.description !== 'string' || !request.description.trim()) return reject(400, 'Task description is required');
  const { minimumCoverage, capacity } = request;
  if (!Number.isSafeInteger(minimumCoverage) || !Number.isSafeInteger(capacity)
      || minimumCoverage < 1 || capacity < minimumCoverage || capacity > 2147483647) {
    return reject(400, 'Capacity must be a whole number at least the positive minimum coverage');
  }
  payload.description = request.description.trim();
  payload.minimumCoverage = minimumCoverage;
  payload.capacity = capacity;
}
// Discard body-supplied identities, permissions and unrelated operation fields.
return [{ json: { canQuery: true, authentikUid, payload } }];
