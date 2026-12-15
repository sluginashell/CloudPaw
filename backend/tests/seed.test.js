// seed.js: safe to run more than once, and fills in missing pet data.
// Runs seed.js as its own program (like `node seed.js`), each test against its
// own new "test_..." schema via DB_SCHEMA; real data in "public" is never
// touched. All of them are dropped at the end.
const { describe, test, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Client } = require('pg');

const BACKEND = path.join(__dirname, '..');

const schemas = [];
let counter = 0;
// A fresh schema name; seed.js creates the schema itself.
function newSchema() {
  const schema = `test_${process.pid}_seed_${++counter}`;
  schemas.push(schema);
  return schema;
}

// Runs SQL (one or more statements) in `schema` on its own connection, which
// uses the same PG* settings as the app. Returns the last statement's rows.
async function sql(schema, text) {
  const client = new Client();
  await client.connect();
  try {
    const results = [].concat(await client.query(`SET search_path TO ${schema}; ${text}`));
    return results.at(-1).rows;
  } finally {
    await client.end();
  }
}

after(async () => {
  for (const schema of schemas) await sql('public', `DROP SCHEMA IF EXISTS ${schema} CASCADE`);
});

// Runs `node seed.js` with DB_SCHEMA set; returns what it printed.
const runSeed = (schema) =>
  execFileSync(process.execPath, ['seed.js'], { cwd: BACKEND, env: { ...process.env, DB_SCHEMA: schema }, encoding: 'utf8' }).trim();

const readPets = (schema) => sql(schema, 'SELECT * FROM pets ORDER BY id');
const edit = (schema, text) => sql(schema, text);

const EXPECTED = {
  Luna: { age: 2, sex: 'Female', location: 'Columbus, OH' },
  Milo: { age: 3, sex: 'Male', location: 'Cleveland, OH' },
  Bella: { age: 1, sex: 'Female', location: 'Cincinnati, OH' },
  Oliver: { age: 4, sex: 'Male', location: 'Dayton, OH' },
  Charlie: { age: 5, sex: 'Male', location: 'Toledo, OH' },
  Sadie: { age: 2, sex: 'Female', location: 'Akron, OH' },
};
const summary = (pets) => Object.fromEntries(pets.map((p) => [p.name, { age: p.age, sex: p.sex, location: p.location }]));

describe('node seed.js', () => {
  test('on a new database: adds the 6 pets with age, sex and location', async () => {
    const schema = newSchema();
    const out = runSeed(schema);
    assert.match(out, /6 added, 0 updated .*, 0 already up to date\./);
    assert.deepEqual(summary(await readPets(schema)), EXPECTED);
  });

  test('running it twice adds no duplicates and changes nothing', async () => {
    const schema = newSchema();
    runSeed(schema);
    const first = await readPets(schema);

    const out = runSeed(schema);
    assert.match(out, /0 added, 0 updated .*, 6 already up to date\./);
    assert.deepEqual(await readPets(schema), first);
  });

  test('on an older database (no location or sex columns): adds the columns and fills them in, keeping ages', async () => {
    // The pets table as it was first created, seeded before location and sex existed.
    const schema = newSchema();
    await sql('public', `CREATE SCHEMA ${schema}`);
    await edit(schema, `
      CREATE TABLE pets (
        id SERIAL PRIMARY KEY, name TEXT NOT NULL, species TEXT, breed TEXT,
        age INTEGER, description TEXT, photo_url TEXT, status TEXT DEFAULT 'available'
      );
      INSERT INTO pets (name, species, breed, age) VALUES
        ('Luna', 'Dog', 'Labrador Retriever', 2), ('Milo', 'Cat', 'Tabby', 3),
        ('Bella', 'Dog', 'Beagle', 1), ('Oliver', 'Cat', 'Maine Coon', 4),
        ('Charlie', 'Dog', 'Golden Retriever', 5), ('Sadie', 'Dog', 'Border Collie', 2);
      UPDATE pets SET status = 'adopted' WHERE name = 'Sadie';
    `);

    const out = runSeed(schema);
    assert.match(out, /0 added, 6 updated/);
    const pets = await readPets(schema);
    assert.equal(pets.length, 6, 'no duplicates');
    assert.deepEqual(summary(pets), EXPECTED);
    assert.equal(pets.find((p) => p.name === 'Sadie').status, 'adopted', 'other columns untouched');

    assert.match(runSeed(schema), /0 added, 0 updated .*, 6 already up to date\./);
  });

  test('never overwrites values that are already set', async () => {
    const schema = newSchema();
    runSeed(schema);
    await edit(schema, `
      UPDATE pets SET age = 7, location = 'Edited City', sex = NULL WHERE name = 'Luna';
      UPDATE pets SET sex = 'Unknown', age = NULL WHERE name = 'Milo';
      UPDATE pets SET location = '' WHERE name = 'Bella';
    `);

    const out = runSeed(schema);
    assert.match(out, /0 added, 3 updated .*, 3 already up to date\./);
    const pets = summary(await readPets(schema));
    assert.deepEqual(pets.Luna, { age: 7, sex: 'Female', location: 'Edited City' }, 'set values kept, empty sex filled');
    assert.deepEqual(pets.Milo, { age: 3, sex: 'Unknown', location: 'Cleveland, OH' }, '"Unknown" is a value, so it is kept');
    assert.equal(pets.Bella.location, 'Cincinnati, OH', 'an empty string counts as missing');
  });

  test('leaves pets that are not in backend/data/pets.json alone', async () => {
    const schema = newSchema();
    runSeed(schema);
    await edit(schema, "INSERT INTO pets (name, species) VALUES ('Biscuit', 'Dog')");

    runSeed(schema);
    const biscuit = (await readPets(schema)).find((p) => p.name === 'Biscuit');
    assert.deepEqual({ age: biscuit.age, sex: biscuit.sex, location: biscuit.location }, { age: null, sex: null, location: null });
    assert.equal((await readPets(schema)).length, 7);
  });
});
