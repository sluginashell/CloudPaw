// TRUST_PROXY: behind a load balancer, the rate limits count each visitor
// separately instead of everyone sharing the load balancer's address.
//
// Set here, before the app loads; this file runs in its own process, so the
// other test files keep the default (off). Requests here pretend to come
// through one proxy: the X-Forwarded-For header ends with the visitor's
// address, as an AWS load balancer sends it.
process.env.TRUST_PROXY = '1';
process.env.RATE_LIMIT_LOGIN = '2';

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

let t;
before(async () => { t = await startTestServer(); });
after(() => t.stop());

const wrongLogin = (forwardedFor) =>
  t.api('POST', '/api/auth/login', {
    body: { email: 'nobody@cloudpaw.test', password: 'wrong-password' },
    headers: { 'X-Forwarded-For': forwardedFor },
  });

describe('TRUST_PROXY=1 (one load balancer in front)', () => {
  test('the setting is applied to Express', () => {
    assert.equal(t.app.get('trust proxy'), 1);
  });

  test('each visitor has their own rate limit counter', async () => {
    assert.equal((await wrongLogin('203.0.113.1')).status, 401);
    assert.equal((await wrongLogin('203.0.113.1')).status, 401);
    assert.equal((await wrongLogin('203.0.113.1')).status, 429, 'visitor 1 reached the limit');

    // Same load balancer (same socket address), different visitor: not blocked.
    assert.equal((await wrongLogin('203.0.113.2')).status, 401, 'visitor 2 is counted separately');
  });

  test('a visitor can\'t get around the limit by sending their own X-Forwarded-For', async () => {
    // The load balancer appends the real address after whatever the visitor sent,
    // and with one proxy trusted only that last entry counts.
    assert.equal((await wrongLogin('198.51.100.7, 203.0.113.1')).status, 429);
    assert.equal((await wrongLogin('10.0.0.1, 198.51.100.8, 203.0.113.1')).status, 429);
  });
});
