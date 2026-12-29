# PostgreSQL integration tests

The CI database job applies the current SQL migrations to an isolated
PostgreSQL 16 database and runs real repository and API integration tests.
It covers concurrent session creation, event sequencing and retries,
session restoration across server restarts, runtime and report leases,
and privacy/redaction and row-level access controls.

To run locally, start a **disposable** PostgreSQL 16 instance on loopback.
For example, using Docker:

```sh
docker run --rm --name master-leeter-test-db \
  -e POSTGRES_PASSWORD=local-test-only \
  -p 127.0.0.1:55432:5432 -d postgres:16
# Wait for the database to be ready.
docker exec master-leeter-test-db pg_isready -U postgres

TEST_DATABASE_ADMIN_URL=postgresql://postgres:local-test-only@127.0.0.1:55432/postgres \
  pnpm --filter @master-leeter/api test:database

docker stop master-leeter-test-db
```

The maintenance URL must use a loopback host and the `postgres` or
`template1` database. The suite creates its own randomly named database
and role, applies every migration, and removes only those generated
resources during cleanup. It never migrates the maintenance database.
Do not use a production database, even through a loopback tunnel.

Ordinary unit tests skip this suite when the URL is unset;
`test:database` requires the URL and fails if the database suite cannot run.
