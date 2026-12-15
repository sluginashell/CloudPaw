const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

// Connection settings come from the standard Postgres environment variables,
// which pg reads itself: PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE (and
// PGSSLMODE). See .env.example for the local Docker database. Two extras:
//
// DB_SCHEMA: use this schema instead of "public" (sets search_path on every
// connection). Tests give each run its own schema so they never touch real
// data. init() creates it if it doesn't exist.
//
// PGSSLROOTCERT: path to a CA bundle (e.g. the RDS global bundle). When set,
// connections use SSL and the server certificate is verified against it.

function readSchemaName(raw) {
  if (raw === undefined || raw === '') return null;
  // Interpolated into SQL below, so only plain lowercase identifiers.
  if (!/^[a-z_][a-z0-9_]*$/.test(raw)) {
    throw new Error(`DB_SCHEMA must be a lowercase identifier (letters, digits, _), got "${raw}"`);
  }
  return raw;
}

const schema = readSchemaName(process.env.DB_SCHEMA);
const sslRootCert = process.env.PGSSLROOTCERT;

const pool = new Pool({
  ...(schema && { options: `-c search_path=${schema}` }),
  ...(sslRootCert && { ssl: { ca: fs.readFileSync(sslRootCert, 'utf8'), rejectUnauthorized: true } }),
});

// An idle client can lose its connection (e.g. the database restarts). Without
// a listener that error would crash the process; the pool replaces the client.
pool.on('error', (err) => {
  console.error('Postgres pool error:', err.message);
});

function query(text, params) {
  return pool.query(text, params);
}

// Runs fn(client) inside BEGIN/COMMIT on one connection, rolling back if it
// throws. Use client.query inside fn; whatever fn returns is returned here.
async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Creates the tables (and the DB_SCHEMA schema) if missing. Safe to call on
// every start and more than once: later calls share the first one's result.
// The advisory lock stops two instances starting at once from racing on
// CREATE TABLE IF NOT EXISTS, which Postgres doesn't make concurrency-safe.
let ready;
function init() {
  ready ??= transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('cloudpaw-schema'))");
    if (schema) await client.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
    await client.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  }).catch((err) => {
    ready = undefined; // let a later call retry
    throw err;
  });
  return ready;
}

module.exports = { query, transaction, init, pool };
