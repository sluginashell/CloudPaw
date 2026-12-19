// POST /api/chat when BEDROCK_MODEL_ID isn't set (the default): a 503, so the
// site uses its built-in replies, and Bedrock is never called. Its own file
// (and process), because the setting is read when the app loads.
delete process.env.BEDROCK_MODEL_ID;

const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { BedrockRuntimeClient } = require('@aws-sdk/client-bedrock-runtime');
const { startTestServer } = require('./helpers');

let t;
let send;
before(async () => {
  send = mock.method(BedrockRuntimeClient.prototype, 'send', async () => ({}));
  t = await startTestServer();
});
after(async () => {
  mock.restoreAll();
  await t.stop();
});

test('POST /api/chat without BEDROCK_MODEL_ID: 503 with the generic message', async () => {
  const res = await t.api('POST', '/api/chat', { body: { message: 'Which dogs are available?' } });
  assert.equal(res.status, 503);
  assert.deepEqual(res.body, { error: 'Chat is not available right now.' });
  assert.equal(send.mock.callCount(), 0);
});
