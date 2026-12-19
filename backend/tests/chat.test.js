// POST /api/chat: questions answered by Amazon Bedrock.
//
// BEDROCK_MODEL_ID is set here, before the app loads (this file runs in its
// own process). Bedrock itself is never called: the client's send() is
// replaced by a mock, so each test decides what "Bedrock" answers and can
// look at exactly what was sent.
process.env.BEDROCK_MODEL_ID = 'test-model-id';
process.env.AWS_REGION = 'us-east-1';

const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { BedrockRuntimeClient } = require('@aws-sdk/client-bedrock-runtime');
const { startTestServer } = require('./helpers');

let t;
let send;
before(async () => {
  send = mock.method(BedrockRuntimeClient.prototype, 'send', async () => { throw new Error('no answer set'); });
  t = await startTestServer();
});
after(async () => {
  mock.restoreAll();
  await t.stop();
});
beforeEach(() => send.mock.resetCalls());

const UNAVAILABLE = { error: 'Chat is not available right now.' };
const answer = (text) => send.mock.mockImplementation(async () => ({
  output: { message: { role: 'assistant', content: [{ text }] } },
  stopReason: 'end_turn',
}));
const chat = (body) => t.api('POST', '/api/chat', { body });
// The ConverseCommand input and options of the last Bedrock call.
const lastCall = () => {
  const [command, options] = send.mock.calls.at(-1).arguments;
  return { input: command.input, options };
};

describe('POST /api/chat', () => {
  test('200 { reply } with the model\'s answer, trimmed', async () => {
    answer('  Luna is a friendly Lab in Columbus. You can apply on her page.  ');
    const res = await chat({ message: '  Which dog is good with kids?  ' });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { reply: 'Luna is a friendly Lab in Columbus. You can apply on her page.' });
    assert.equal(res.headers.get('cache-control'), 'no-store');

    const { input, options } = lastCall();
    assert.equal(input.modelId, 'test-model-id');
    assert.deepEqual(input.messages, [{ role: 'user', content: [{ text: 'Which dog is good with kids?' }] }], 'one message, no history');
    assert.deepEqual(input.inferenceConfig, { maxTokens: 300, temperature: 0.3 });
    assert.ok(options.abortSignal instanceof AbortSignal, 'the call has a timeout');
  });

  test('the system prompt has the rules and every available pet, with its details', async () => {
    answer('OK.');
    await chat({ message: 'Hi' });
    const prompt = lastCall().input.system[0].text;

    assert.match(prompt, /CloudPaw adoption assistant/);
    assert.match(prompt, /Never invent pets/);
    assert.match(prompt, /2-4 short sentences/);
    assert.match(prompt, /no markdown/);
    assert.match(prompt, /steer the conversation back to adopting/);
    assert.match(prompt, /- id 1: Luna; species: Dog; breed: Labrador Retriever; age: 2 years old; sex: Female; location: Columbus, OH/);
    for (const name of ['Luna', 'Milo', 'Bella', 'Oliver', 'Charlie', 'Sadie']) assert.match(prompt, new RegExp(`: ${name};`));
  });

  test('adopted pets are left out of the system prompt', async () => {
    await t.db.query("UPDATE pets SET status = 'adopted' WHERE name IN ('Bella', 'Sadie')");
    answer('OK.');
    await chat({ message: 'Which pets can I adopt?' });
    const prompt = lastCall().input.system[0].text;

    for (const name of ['Luna', 'Milo', 'Oliver', 'Charlie']) assert.match(prompt, new RegExp(`: ${name};`), name);
    assert.doesNotMatch(prompt, /Bella/);
    assert.doesNotMatch(prompt, /Sadie/);
  });

  test('400 under message when it is missing, empty, not text or over 500 characters; Bedrock is not called', async () => {
    const cases = [
      [{}, 'This field is required.'],
      [{ message: '' }, 'This field is required.'],
      [{ message: '   ' }, 'This field is required.'],
      [{ message: 42 }, 'Must be text.'],
      [{ message: 'a'.repeat(501) }, 'Must be 500 characters or fewer.'],
    ];
    for (const [body, message] of cases) {
      const res = await chat(body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.deepEqual(res.body, { error: 'Please fix the highlighted fields.', fields: { message } });
    }
    assert.equal(send.mock.callCount(), 0);

    answer('OK.');
    assert.equal((await chat({ message: ` ${'a'.repeat(500)} ` })).status, 200, '500 characters after trimming is fine');
  });

  test('503 with the generic message when Bedrock fails; the error is logged, not sent', async (ctx) => {
    const log = ctx.mock.method(console, 'error', () => {});
    send.mock.mockImplementation(async () => {
      throw Object.assign(new Error('SIMULATED AccessDeniedException: not authorized to perform bedrock:InvokeModel'), { name: 'AccessDeniedException' });
    });
    const res = await chat({ message: 'Hello?' });

    assert.equal(res.status, 503);
    assert.deepEqual(res.body, UNAVAILABLE);
    assert.doesNotMatch(res.text, /SIMULATED|AccessDenied|bedrock/i);
    const entry = JSON.parse(log.mock.calls[0].arguments[0]);
    assert.equal(entry.message, 'Chat failed');
    assert.match(entry.error, /^SIMULATED/);
    assert.ok(!JSON.stringify(entry).includes('Hello?'), 'the visitor\'s message is not logged');
  });

  test('503 when Bedrock answers with no text', async (ctx) => {
    ctx.mock.method(console, 'error', () => {});
    send.mock.mockImplementation(async () => ({ output: { message: { role: 'assistant', content: [] } }, stopReason: 'max_tokens' }));
    const res = await chat({ message: 'Hello?' });
    assert.equal(res.status, 503);
    assert.deepEqual(res.body, UNAVAILABLE);
  });
});
