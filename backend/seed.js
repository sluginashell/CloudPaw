/* =============================================================================
   CloudPaw — load the sample pets from backend/data/pets.json

   Usage (from the backend folder):  node --env-file-if-exists=.env seed.js
   (creates the tables first if they don't exist yet)

   Safe to run more than once. For each pet in backend/data/pets.json, matched by name:
     - not in the database yet: it's added
     - already there: only its empty age, sex and location are filled in from
       the file. Values that are already set are never changed, so edits made
       on the site are kept.
   Everything runs in one transaction: if anything fails, nothing is changed.

   Can also be required: exports seed(), which returns the counts and leaves
   the connection pool open (the tests use this).
   ============================================================================= */

const db = require('./db');
const raw = require('./data/pets.json');
const pets = Array.isArray(raw) ? raw : raw.pets;

// The columns filled in for pets that already exist.
const FILLABLE = ['age', 'sex', 'location'];
const isEmpty = (value) => value === null || value === undefined || value === '';

const FIND_BY_NAME = 'SELECT id, age, sex, location FROM pets WHERE name = $1 ORDER BY id';
const INSERT = `INSERT INTO pets
  (name, species, breed, age, sex, description, photo_url, location)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`;
// COALESCE keeps the current value unless it's empty.
const FILL_MISSING = `UPDATE pets SET
  age = COALESCE(age, $1),
  sex = COALESCE(NULLIF(sex, ''), $2),
  location = COALESCE(NULLIF(location, ''), $3)
  WHERE id = $4`;

// One pet from the file, in database columns (accepts a few older field names).
function fromFile(p) {
  return {
    name: p.name,
    species: p.species ?? p.type ?? null,
    breed: p.breed ?? null,
    age: typeof p.age === 'number' ? p.age : null,
    sex: p.sex ?? null,
    description: p.description ?? p.bio ?? null,
    photo_url: p.photo ?? p.image ?? p.img ?? null,
    location: p.location ?? null,
  };
}

function seed() {
  return db.transaction(async (client) => {
    const counts = { added: 0, updated: 0, unchanged: 0 };
    for (const pet of pets.map(fromFile)) {
      const { rows: existing } = await client.query(FIND_BY_NAME, [pet.name]);
      if (existing.length === 0) {
        await client.query(INSERT, [
          pet.name, pet.species, pet.breed, pet.age, pet.sex, pet.description, pet.photo_url, pet.location,
        ]);
        counts.added++;
        continue;
      }
      for (const row of existing) {
        const fills = FILLABLE.filter((column) => isEmpty(row[column]) && !isEmpty(pet[column]));
        if (fills.length) {
          await client.query(FILL_MISSING, [pet.age, pet.sex, pet.location, row.id]);
          counts.updated++;
        } else {
          counts.unchanged++;
        }
      }
    }
    return counts;
  });
}

async function main() {
  try {
    await db.init();
    const { added, updated, unchanged } = await seed();
    console.log(
      `Seeded pets from backend/data/pets.json: ${added} added, ${updated} updated ` +
      `(missing age, sex or location filled in), ${unchanged} already up to date.`
    );
  } finally {
    await db.pool.end();
  }
}

module.exports = { seed };

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
