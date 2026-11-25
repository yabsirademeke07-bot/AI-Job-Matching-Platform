# Local database setup

The backend requires a running MySQL server. The `ECONNREFUSED` error means
there is no MySQL server accepting connections at the configured host and port;
it is not caused by the frontend or the application migrations.

## Docker Desktop (recommended)

1. Install and start Docker Desktop for Windows.
2. From the repository root, start the local MySQL service:

   ```powershell
   npm run db:up
   ```

   The first startup initializes the `job_matching` database from
   `backend/database/schema.sql`. Initialization may take a little time; wait
   until the container reports healthy:

   ```powershell
   docker compose ps
   ```

3. Copy `backend/.env.example` to `backend/.env` if you have not already, then
   set the database values to match the local container:

   ```dotenv
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=localdevpassword
   DB_NAME=job_matching
   ```

   `localdevpassword` is only a development credential. Do not use it outside
   a local development environment. If you set `MYSQL_ROOT_PASSWORD` in the
   repository-root `.env` before starting Compose, use that same value for
   `DB_PASSWORD`.

4. Start the application from the repository root:

   ```powershell
   npm run dev
   ```

The database data is stored in the `job_matching_mysql_data` Docker volume and
survives container restarts. The schema file is imported only when that volume
is first created; changing the schema later does not automatically re-import it.
Do not delete the volume to retry initialization if it contains data you need.

## Existing MySQL installation

Start the MySQL Windows service (or your existing MySQL instance), then set
`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` in
`backend/.env` to match it. Ensure that `job_matching` exists and has been
initialized with `backend/database/schema.sql`.
