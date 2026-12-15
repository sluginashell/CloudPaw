/* =============================================================================
   Shared test setup.

   startTestServer() gives each test file its own throwaway copy of the app:
     1. sets DB_SCHEMA to "test_<process id>" BEFORE the app is loaded, so every
        query runs in that schema and real data in "public" is never touched
     2. creates the schema (dropping a leftover one with the same name first),
        then the tables with db.init()
     3. seeds it with the real seed.js (the 6 pets from backend/data/pets.json)
     4. starts the app on a free port (port 0 = let the OS pick)
   stop() closes the server, drops the schema with everything in it and ends
   the connection pool.

   The connection itself comes from the PG* environment variables (backend/.env
   locally, the workflow in CI). node --test runs each test file in its own
   process, so each file gets its own schema and its own port.
   ============================================================================= */

const http = require('node:http');

// Makes every query whose SQL matches `pattern` fail with `message` while
// `fn` runs, then restores normal behavior. Patches pg's Client, which every
// query goes through (db.query, db.transaction and the pool alike), so the
// server and the tests are affected the same way.
async function failQueries(pattern, fn, message = 'SIMULATED database failure') {
  const proto = require('pg').Client.prototype;
  const realQuery = proto.query;
  proto.query = function (config, values, callback) {
    const text = typeof config === 'string' ? config : config && config.text;
    if (typeof text === 'string' && pattern.test(text)) {
      const err = new Error(message);
      const cb = typeof values === 'function' ? values : callback;
      if (typeof cb === 'function') return void process.nextTick(cb, err); // pg-pool calls it this way
      return Promise.reject(err);
    }
    return realQuery.apply(this, arguments);
  };
  try {
    return await fn();
  } finally {
    proto.query = realQuery;
  }
}

async function startTestServer() {
  process.env.DB_SCHEMA = `test_${process.pid}`;

  // The tests sign up and sign in many times from the same address within
  // seconds, so raise the rate limits for them. Only when not already set: a
  // test file that checks the limits sets its own low values before calling this.
  for (const name of ['RATE_LIMIT_LOGIN', 'RATE_LIMIT_SIGNUP', 'RATE_LIMIT_FORMS']) {
    process.env[name] ??= '1000';
  }
  // No request log lines in the test output, unless a test file turns them on.
  process.env.LOG_REQUESTS ??= 'false';

  // Safety check before anything is created or dropped: only ever a test_
  // schema, never "public" or a real one.
  const schema = process.env.DB_SCHEMA;
  if (!/^test_[a-z0-9_]+$/.test(schema)) {
    throw new Error(`Refusing to run tests: DB_SCHEMA is "${schema}", expected one starting with "test_"`);
  }

  // And confirm the app's connections really use it (e.g. db.js wasn't loaded
  // earlier, before DB_SCHEMA was set), still before changing anything.
  const db = require('../db');
  const { rows } = await db.query("SELECT current_setting('search_path') AS path");
  if (rows[0].path !== schema) {
    await db.pool.end();
    throw new Error(`Refusing to run tests: queries use search_path "${rows[0].path}", expected "${schema}"`);
  }

  await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await db.query(`CREATE SCHEMA ${schema}`);
  await db.init();

  await require('../seed').seed();

  const app = require('../server');
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  // Sends a request and returns { status, headers, body (parsed JSON or null), text }.
  async function api(method, urlPath, { token, body, headers: extraHeaders } = {}) {
    const headers = { ...extraHeaders };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(base + urlPath, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      // Not JSON (e.g. an HTML page); callers can use text.
    }
    return { status: res.status, headers: res.headers, body: json, text };
  }

  // GET with the path sent exactly as written. fetch() cleans up "../" before
  // sending, so path-trick requests need the lower-level http module.
  function rawGet(rawPath) {
    return new Promise((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: rawPath }, (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode));
        })
        .on('error', reject);
    });
  }

  let counter = 0;
  const uniqueEmail = (prefix) => `${prefix}-${++counter}@cloudpaw.test`;

  // Signs up through the API (always creates an adopter). Returns { user, token, email, password }.
  async function signupAdopter() {
    const email = uniqueEmail('adopter');
    const password = 'adopter-password-123';
    const res = await api('POST', '/api/auth/signup', { body: { name: 'Test Adopter', email, password } });
    if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${res.text}`);
    return { ...res.body, email, password };
  }

  // Creates an admin the same way create-admin.js does (hashPassword + role
  // 'admin'), then signs in through the API. Returns { user, token, email, password }.
  async function createAdmin() {
    const { hashPassword } = require('../auth');
    const email = uniqueEmail('admin');
    const password = 'admin-password-123';
    await db.query("INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')", [
      'Test Admin', email, await hashPassword(password),
    ]);
    const res = await api('POST', '/api/auth/login', { body: { email, password } });
    if (res.status !== 200) throw new Error(`admin login failed: ${res.status} ${res.text}`);
    return { ...res.body, email, password };
  }

  async function stop() {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await db.pool.end();
  }

  // The first row of a query, or undefined; for checking what was saved.
  const row = async (text, params) => (await db.query(text, params)).rows[0];

  return { base, db, schema, app, row, api, rawGet, uniqueEmail, signupAdopter, createAdmin, failQueries, stop };
}

module.exports = { startTestServer };
