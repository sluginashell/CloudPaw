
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
Each IP address can make, per 15 minutes: 10 failed sign-ins, 5 sign-ups, 20 adoption applications, 20 contact messages and 20 chat messages. After that, the API answers `429 Too Many Requests` until the 15 minutes are up. Change the limits with `RATE_LIMIT_LOGIN`, `RATE_LIMIT_SIGNUP` and `RATE_LIMIT_FORMS` (for example `RATE_LIMIT_LOGIN=50 npm start`). The counts are kept in the server's memory and reset when it restarts. Behind a load balancer, set `TRUST_PROXY` (see [Backend settings](#backend-settings-environment-variables)) so each visitor is counted separately. On AWS each instance keeps its own counts, so with two instances running, a visitor can get up to double the limit. That's acceptable for the demo.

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
Set them in `backend/.env` (which `npm start` loads), or when starting the server (e.g. `PORT=8080 npm start`). Variables set in the terminal or by the system win over `.env`. For AWS, see [What to set on AWS](#what-to-set-on-aws). An invalid value stops the server at startup with a message naming it.

| Setting | Default | What it does |
|---|---|---|
| `ALLOWED_ORIGIN` | Not set: any website may call the API from a browser | Comma-separated list of site addresses allowed to call the API, e.g. `http://localhost:3000,https://d1234.cloudfront.net`. Each must be a bare address (`https://…`, no path). |
| `NODE_ENV` | `development` | `production` gives Express its production settings and warns at startup if `ALLOWED_ORIGIN` isn't set. |
| `LOG_REQUESTS` | On | One JSON log line per `/api` request (method, path, status, time taken). `false` turns it off. Passwords, tokens, request bodies and query strings are never logged. |
| `PORT` | `3000` | Port the server listens on. On AWS, the load balancer sends requests to this port. |
| `HOST` | Every network interface | Address the server listens on, e.g. `127.0.0.1` for this computer only. Leave it unset on AWS so the load balancer can reach the server. |
| `TRUST_PROXY` | Not set: no proxy | How many proxies are in front of the server: `1` behind the load balancer alone, `2` if CloudFront is in front of it too. The server then takes each visitor's address from the `X-Forwarded-For` header, so the rate limits count visitors separately instead of everyone sharing the load balancer's address. Must be a whole number; never set it higher than the real number of proxies, or visitors could fake their address. `0` is the same as not set. |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | Set in `backend/.env` (see [Set up `.env`](#set-up-env)) | The Postgres connection, using Postgres's standard variable names. |
| `PGSSLROOTCERT` | Not set: no SSL | Path to a certificate bundle. When set, the connection uses SSL and checks the database server's certificate against it. On AWS, the RDS certificate bundle. |
| `DB_SCHEMA` | Not set: the `public` schema | Use a different schema in the same database. The tests set their own; you normally leave it unset. |
| `BEDROCK_MODEL_ID` | Not set: chat is off | The Amazon Bedrock model ID or inference profile ID that answers the chat widget (`POST /api/chat`). While it's unset, or whenever Bedrock fails, the API answers `503` and the widget uses its built-in replies instead. |
| `AWS_REGION` | Not set | The AWS region to call Bedrock in, e.g. `us-east-1`. Needed when `BEDROCK_MODEL_ID` is set. AWS credentials come from the usual places (on EC2, the instance's IAM role). |
| `RATE_LIMIT_LOGIN`, `RATE_LIMIT_SIGNUP`, `RATE_LIMIT_FORMS` | `10`, `5`, `20` per 15 minutes | See [Rate limits](#rate-limits). `RATE_LIMIT_FORMS` also limits chat messages, with a separate count. |

### Frontend setting (`frontend/js/config.js`)
| Setting | Default | What it does |
|---|---|---|
| `API_BASE` | `"/api"` | Where the browser sends API requests. `"/api"` means the API is on the same address as the site. |

`frontend/js/config.js` is the only frontend file that differs between environments; nothing else needs editing.

### What to set on AWS
The backend runs on EC2 instances in an **Auto Scaling group (minimum 1, maximum 2)** launched from an AMI, behind an **Application Load Balancer**. Its data is in a PostgreSQL 16 database on **RDS**. The frontend is on S3 and calls the API at the load balancer's DNS name. CloudFront in front of S3 is optional and set up separately.

```
browser ──> S3 (or CloudFront)               the site's files
browser ──> Application Load Balancer :80 ──> EC2 :3000 (Auto Scaling group, 1 to 2) ──> RDS Postgres :5432
```

**Security groups (Safia):**
| Group | Allows in | From |
|---|---|---|
| Load balancer | Port 80 (HTTP) | Anywhere |
| EC2 instances | Port 3000 | The load balancer's security group only |
| RDS | Port 5432 | The EC2 instances' security group only |

RDS is not publicly accessible. To run the seed or create-admin scripts, connect to an instance (for example with Session Manager) and run them there.

**Database (Safia, RDS):** a PostgreSQL 16 instance with a database called `cloudpaw`.

**Backend (Safia, AMI + Auto Scaling group):**
- Build the AMI from an instance with Node.js 24, the project in place and `npm ci` run in `backend/`. It also needs the RDS certificate bundle, for example at `/etc/ssl/rds/global-bundle.pem`:
  ```bash
  sudo mkdir -p /etc/ssl/rds
  sudo curl -o /etc/ssl/rds/global-bundle.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
  ```
- Run `npm start` under a process manager such as systemd, so the server starts at boot on every instance the group launches and restarts if it stops.
- Settings, in `backend/.env` on the instance (readable only by the user that runs the app: `chmod 600 .env`):
  ```
  NODE_ENV=production
  ALLOWED_ORIGIN=http://<your-bucket>.s3-website-<region>.amazonaws.com
  TRUST_PROXY=1
  PGHOST=<your-rds-endpoint>.rds.amazonaws.com
  PGPORT=5432
  PGUSER=<rds-username>
  PGPASSWORD=<rds-password>
  PGDATABASE=cloudpaw
  PGSSLROOTCERT=/etc/ssl/rds/global-bundle.pem
  ```
  - `ALLOWED_ORIGIN` is the frontend's address: the S3 website address, or the CloudFront address if you use CloudFront. List both, separated by a comma, if people use both. Browsers then let only those sites call the API; unset, any website could.
  - `TRUST_PROXY=1` because the load balancer is the one proxy in front of the server. If CloudFront ever forwards API requests to the load balancer, use `2`.
  - `PG*` point at the RDS endpoint, and `PGSSLROOTCERT` makes the connection use SSL and check that it really is your RDS database.
  - To turn on the AI chat, add `BEDROCK_MODEL_ID=<model or inference profile ID>` and `AWS_REGION=<region>` (see the IAM role below). Without them the chat widget still works, with its built-in replies.
  - Leave `PORT` (3000) and `HOST` unset. Leave `LOG_REQUESTS` on; with systemd the log lines go to the journal (`journalctl`), and the CloudWatch agent can send them on to CloudWatch.
- **IAM role for the chat:** the instances' IAM role (in the launch template) needs `bedrock:InvokeModel` on the model in `BEDROCK_MODEL_ID`. The chat uses Bedrock's Converse API, which is covered by that permission. For a foundation model, allow its ARN, `arn:aws:bedrock:<region>::foundation-model/<model-id>`. For a cross-region inference profile (IDs starting with `us.`, `eu.` and so on), allow the inference profile's ARN and the foundation model's ARN in each region the profile can route to. The model must also be enabled for your account under Model access in the Bedrock console. No access keys go on the instance: the SDK picks up the role automatically.
- The tables are created automatically when the first instance starts. Seed the database and create the admin account once, from any instance, as locally: `node --env-file=.env seed.js` and `node --env-file=.env create-admin.js you@example.com "Your Name"`.

**Load balancer (Safia):**
- A target group on port 3000 (HTTP) with the Auto Scaling group's instances, health-checking `/api/health`. An instance that can't reach the database answers `503` there, so the load balancer stops sending it requests.
- A listener on port 80 (HTTP) forwarding to the target group.
- **For the demo, the listener is HTTP**, so traffic between browsers and the API isn't encrypted, including sign-in passwords and tokens. HTTPS needs a certificate on the load balancer (from AWS Certificate Manager, which requires a domain name) and a listener on port 443.
- **Rate limits are counted on each instance separately.** With two instances running, a visitor can get up to double each limit. That's acceptable for the demo; a shared store such as Redis would fix it.

**Frontend (Shelley, S3, and CloudFront if used):**
- Set `API_BASE` in `frontend/js/config.js` to the load balancer's address plus `/api`, e.g. `"http://<your-alb-dns-name>/api"`. The load balancer's DNS name stays the same for its lifetime, whatever instances are running.
- Upload the contents of the `frontend/` folder to the root of the bucket (so `frontend/index.html` becomes `index.html`), for example `aws s3 sync frontend/ s3://<your-bucket>/`. Nothing outside `frontend/` goes to S3.
- Turn on static website hosting for the bucket, with `index.html` as the index document and `404.html` as the error document.
- **Use the S3 website address (`http://`), not CloudFront's `https://` address, while the load balancer is HTTP.** A page loaded over HTTPS can't call an HTTP API: the browser blocks it as mixed content. If you put CloudFront in front of S3, the load balancer needs HTTPS first.
- Allow the API's address in the Content-Security-Policy by adding `connect-src 'self' http://<your-alb-dns-name>`. Locally Express sends this header; on S3 there is no CSP unless CloudFront adds one.
- If you use CloudFront:
  - Set a custom error response for 403 and 404 to `/404.html` with status 404.
  - Add a response headers policy with the same security headers Express sends locally, plus the `connect-src` above. That's this Content-Security-Policy:
    ```
    default-src 'self'; base-uri 'self'; connect-src 'self' https://<your-api-address>; font-src 'self' https://fonts.gstatic.com; form-action 'self'; frame-ancestors 'self'; img-src 'self' data: https:; object-src 'none'; script-src 'self'; script-src-attr 'none'; style-src 'self' https://fonts.googleapis.com
    ```
    plus `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` and `Referrer-Policy: no-referrer`.

### Checking a deployment
`GET /api/health` returns `200 {"status":"ok"}` when the API is up and the database answers, and `503` otherwise (the details are in the logs). The load balancer uses it as its health check. Open `http://<your-alb-dns-name>/api/health` to test the whole path: load balancer, an instance and RDS. In the target group, every instance should show as healthy.
