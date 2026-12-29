const row = $input.first().json || {};
const respond = (statusCode, body) => [{ json: { statusCode, body } }];
// Never expose SQL, connection details or credential errors to the browser.
if (row.error) return respond(503, { error: 'Task Coordination is temporarily unavailable. Please try again later.' });
let result = row.result;
if (typeof result === 'string') {
  try { result = JSON.parse(result); }
  catch { return respond(502, { error: 'Task Coordination returned an invalid response' }); }
}
if (!result || !Number.isInteger(result.statusCode) || result.statusCode < 200
    || result.statusCode > 599 || (result.statusCode >= 300 && result.statusCode < 400)
    || !result.body || typeof result.body !== 'object' || Array.isArray(result.body)) {
  return respond(502, { error: 'Task Coordination returned an invalid response' });
}
if (result.statusCode >= 500) return respond(503, { error: 'Task Coordination is temporarily unavailable. Please try again later.' });
return respond(result.statusCode, result.body);
