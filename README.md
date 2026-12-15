
# CloudPaw

A cloud-native pet adoption platform

## Team
- Shelley Baker
- Safia Dad

## Course
CLOUD 495 Capstone, Franklin University

## Status
Week 1 - Setting up the project.

Week 2-3 - Designed the database and built the pet listings API. Added search and filters, the adoption form, and form storage.

Week 4 - Added login. Connecting the frontend to the API and planning the move to AWS.

Not built yet: pet photo upload and image storage. The sample pets' photos are files in `frontend/images/pets/`. For other pets, admins paste a link to a photo (`https://` only), and pets without one show a default image.

## Getting Started

Runs the full site and API locally at http://localhost:3000.

### Prerequisites
- [nvm](https://github.com/nvm-sh/nvm) (Node Version Manager)
- Node.js 24 LTS. The version is set in the `.nvmrc` file in the project root, so you don't need to type it. From the project folder, run:
  ```bash
  nvm install   # first time only: installs the version in .nvmrc
  nvm use       # switches to it; run this in each new terminal
  ```

### Install
All backend commands run from the `backend` folder.
```bash
cd backend
npm install
```

### Start Postgres
The backend stores its data in PostgreSQL 16. Pick one of the two options below; either way you end up with a database called `cloudpaw` on `localhost:5432`.

**Option A: Docker**
```bash
docker run -d --name cloudpaw-db -p 5432:5432 \
  -e POSTGRES_PASSWORD=devpass -e POSTGRES_DB=cloudpaw \
  -v cloudpaw-pgdata:/var/lib/postgresql/data \
  postgres:16
```
This creates the `cloudpaw` database, with user `postgres` and password `devpass`. The data is kept in the `cloudpaw-pgdata` volume, so it survives restarts. After a reboot, start it again with `docker start cloudpaw-db`.

**Option B: Homebrew (macOS)**
```bash
brew install postgresql@16
brew services start postgresql@16   # starts now and at every login
$(brew --prefix postgresql@16)/bin/createdb cloudpaw
```
Homebrew doesn't put `postgresql@16`'s commands on your PATH, which is why `createdb` needs the full path above. To type plain `createdb` and `psql` instead, add this line to `~/.zshrc` and open a new terminal:
```bash
export PATH="$(brew --prefix postgresql@16)/bin:$PATH"
```
Homebrew's Postgres has no `postgres` user or password. You connect as your Mac username (`whoami` shows it), so set up `.env` as described in the next step.

### Set up `.env`
The backend reads its database connection from `backend/.env`. Start from the example:
```bash
cp .env.example .env
```
- **Docker:** the example values already match; nothing to change.
- **Homebrew:** set `PGUSER` to your Mac username and leave `PGPASSWORD` empty:
  ```
  PGUSER=your-mac-username
  PGPASSWORD=
  ```

`.env` is ignored by Git, so it stays on your computer. `npm start` and `npm test` load it automatically. If you'd rather not use a file, set the same `PG*` variables in your terminal instead (see [Backend settings](#backend-settings-environment-variables)).

The tables are created automatically the first time the server, the seed script or the tests connect. If you used SQLite before, the old `backend/cloudpaw.db` file isn't used or copied over; you can delete it, then seed again and recreate your admin account.

### Seed the database
```bash
node --env-file=.env seed.js
```
This loads the sample pets from `backend/data/pets.json`. It's safe to run again: pets that are already there aren't added twice, and any missing age, sex or location is filled in from the file without changing values that are already set. Run it after pulling changes to `backend/data/pets.json` to update an existing database.

### Create an admin account
```bash
node --env-file=.env create-admin.js you@example.com "Your Name"
```
You'll be asked for a password (at least 8 characters). Admins can use the Add Pet and Applications pages, and change a pet's photo link from that pet's page. Running it again for the same email resets that account's password.

### Start the server
```bash
npm start
```
Then open http://localhost:3000.

### Running tests
Postgres must be running and `.env` set up (see above); the server doesn't need to be running.
```bash
cd backend
npm test
```
Each test file creates its own `test_...` schema in the `cloudpaw` database and drops it when it finishes, so the tests never change your pets, accounts or applications. They also run automatically in GitHub Actions on every push and pull request to `main`, against a Postgres 16 container.

### Production mode
API errors always come back as JSON with a short message and no internal details (the full error is logged on the server). To also run Express with its production settings, set `NODE_ENV`:
```bash
NODE_ENV=production npm start            # macOS / Linux
$env:NODE_ENV="production"; npm start    # Windows PowerShell
```

### Rate limits
Each IP address can make, per 15 minutes: 10 failed sign-ins, 5 sign-ups, 20 adoption applications and 20 contact messages. After that, the API answers `429 Too Many Requests` until the 15 minutes are up. Change the limits with `RATE_LIMIT_LOGIN`, `RATE_LIMIT_SIGNUP` and `RATE_LIMIT_FORMS` (for example `RATE_LIMIT_LOGIN=50 npm start`). The counts are kept in the server's memory and reset when it restarts. On AWS this works because the backend is a single EC2 instance; with more than one instance, each would keep its own counts.

### Troubleshooting
- **`ECONNREFUSED` or `connect ... 5432`:** Postgres isn't running. Start it with `docker start cloudpaw-db` (Docker) or `brew services start postgresql@16` (Homebrew).
- **`role "postgres" does not exist`:** you're using Homebrew's Postgres with the Docker settings. In `backend/.env`, set `PGUSER` to your Mac username and `PGPASSWORD=` (empty).
- **`password authentication failed`:** `PGUSER` or `PGPASSWORD` in `backend/.env` doesn't match the database. For Docker they're `postgres` and `devpass`.
- **`database "cloudpaw" does not exist`:** create it with `createdb cloudpaw` (Homebrew), or check `PGDATABASE` in `backend/.env`.
- **`node: .env: not found`:** you haven't created `backend/.env` yet (`cp .env.example .env`), or you're not in the `backend` folder.
- **`Cannot find module ... server.js`:** you're in the wrong folder. Run `cd backend` first.

## Configuration

Everything that differs between running locally and on AWS is a setting, not code. With nothing set, the app behaves exactly as described above.

### Backend settings (environment variables)
Set them in `backend/.env` (which `npm start` loads), or when starting the server (e.g. `PORT=8080 npm start`). Variables set in the terminal or by the system win over `.env`. On AWS they go in `.env` on the EC2 instance (see [What to set on AWS](#what-to-set-on-aws)). An invalid value stops the server at startup with a message naming it.

| Setting | Default | What it does |
|---|---|---|
| `ALLOWED_ORIGIN` | Not set: any website may call the API from a browser | Comma-separated list of site addresses allowed to call the API, e.g. `http://localhost:3000,https://d1234.cloudfront.net`. Each must be a bare address (`https://…`, no path). |
| `NODE_ENV` | `development` | `production` gives Express its production settings and warns at startup if `ALLOWED_ORIGIN` isn't set. |
| `LOG_REQUESTS` | On | One JSON log line per `/api` request (method, path, status, time taken). `false` turns it off. Passwords, tokens, request bodies and query strings are never logged. |
| `PORT` | `3000` | Port the server listens on. On EC2, CloudFront connects to this port. |
| `HOST` | Every network interface | Address the server listens on, e.g. `127.0.0.1` for this computer only. Leave it unset on EC2 so CloudFront can reach the server. |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | Set in `backend/.env` (see [Set up `.env`](#set-up-env)) | The Postgres connection, using Postgres's standard variable names. |
| `PGSSLROOTCERT` | Not set: no SSL | Path to a certificate bundle. When set, the connection uses SSL and checks the database server's certificate against it. On AWS, the RDS certificate bundle. |
| `DB_SCHEMA` | Not set: the `public` schema | Use a different schema in the same database. The tests set their own; you normally leave it unset. |
| `RATE_LIMIT_LOGIN`, `RATE_LIMIT_SIGNUP`, `RATE_LIMIT_FORMS` | `10`, `5`, `20` per 15 minutes | See [Rate limits](#rate-limits). |

### Frontend setting (`frontend/js/config.js`)
| Setting | Default | What it does |
|---|---|---|
| `API_BASE` | `"/api"` | Where the browser sends API requests. `"/api"` means the API is on the same address as the site. |

`frontend/js/config.js` is the only frontend file that differs between environments; nothing else needs editing.

### What to set on AWS
The frontend is on S3 + CloudFront. The backend runs on an EC2 instance, with its data in a PostgreSQL 16 database on RDS. **CloudFront forwards `/api/*` to the EC2 instance**, so the site and the API share one address.

**Database (Safia, RDS):**
- Create a PostgreSQL 16 instance with a database called `cloudpaw`.
- Its security group allows port 5432 only from the EC2 instance's security group. Don't make it publicly accessible.

**Backend (Safia, EC2):**
- Install Node.js 24, copy the project to the instance, and run `npm ci` in `backend/`.
- Download the RDS certificate bundle, for example to `/etc/ssl/rds/global-bundle.pem`:
  ```bash
  sudo mkdir -p /etc/ssl/rds
  sudo curl -o /etc/ssl/rds/global-bundle.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
  ```
- Create `backend/.env` on the instance, readable only by the user that runs the app (`chmod 600 .env`):
  ```
  NODE_ENV=production
  ALLOWED_ORIGIN=https://<your-cloudfront-address>
  PGHOST=<your-rds-endpoint>.rds.amazonaws.com
  PGPORT=5432
  PGUSER=<rds-username>
  PGPASSWORD=<rds-password>
  PGDATABASE=cloudpaw
  PGSSLROOTCERT=/etc/ssl/rds/global-bundle.pem
  ```
  - `PG*` point at the RDS endpoint. `PGSSLROOTCERT` makes the connection use SSL and check that it really is your RDS database.
  - `ALLOWED_ORIGIN` is the frontend's address. With `/api/*` forwarded, the browser doesn't need CORS, but this stops any other website from calling the API.
  - Leave `PORT` (3000) and `HOST` unset unless you have a reason to change them.
  - Leave `LOG_REQUESTS` on. The log lines go to the server's output; with systemd that's the journal (`journalctl`), and the CloudWatch agent can send them on to CloudWatch.
- Seed the database and create the admin account from the instance, as locally: `node --env-file=.env seed.js` and `node --env-file=.env create-admin.js you@example.com "Your Name"`. The tables are created automatically on first connect.
- Run `npm start` under a process manager such as systemd, so the server starts at boot and restarts if it stops.
- The instance's security group allows the `PORT` (3000) only from CloudFront: use the AWS-managed prefix list `com.amazonaws.global.cloudfront.origin-facing`. Also allow SSH (port 22) from your own IP only.

**Frontend (Shelley, S3 + CloudFront):**
- Upload the contents of the `frontend/` folder to the root of the bucket (so `frontend/index.html` becomes `index.html`), for example `aws s3 sync frontend/ s3://<your-bucket>/`. Nothing outside `frontend/` goes to S3. `js/config.js` can stay as it is: `API_BASE` stays `"/api"`.
- In CloudFront, add an origin for the EC2 instance:
  - Use the instance's public DNS name, with protocol HTTP only and HTTP port 3000 (the backend's `PORT`).
  - Give the instance an Elastic IP, so that DNS name doesn't change when the instance restarts.
- Add a behavior for `/api/*` pointing at that origin, with caching disabled, all HTTP methods allowed, and the `Authorization` header and query strings forwarded.
- Set a custom error response for 403 and 404 to `/404.html` with status 404.
- Add a response headers policy with the same security headers Express sends locally, including this Content-Security-Policy:
  ```
  default-src 'self'; base-uri 'self'; font-src 'self' https://fonts.gstatic.com; form-action 'self'; frame-ancestors 'self'; img-src 'self' data: https:; object-src 'none'; script-src 'self'; script-src-attr 'none'; style-src 'self' https://fonts.googleapis.com
  ```
  plus `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` and `Referrer-Policy: no-referrer`.

If the frontend ever calls the backend on its own address instead of through CloudFront:
- Set `API_BASE` in `frontend/js/config.js` to that URL. It must be `https://`, which means putting a certificate in front of the instance, for example with a load balancer.
- Keep `ALLOWED_ORIGIN` set to the CloudFront address.
- Add the API's address to `connect-src` in the Content-Security-Policy.

### Checking a deployment
`GET /api/health` returns `200 {"status":"ok"}` when the API is up and the database answers, and `503` otherwise (the details are in the logs). Check it through CloudFront (`https://<your-cloudfront-address>/api/health`) to test the whole path: CloudFront, the EC2 instance and RDS.
