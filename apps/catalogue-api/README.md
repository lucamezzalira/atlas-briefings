# catalogue-api

Read-only catalogue of trips. `GET /health`, `GET /api/catalogue`, and `GET /api/catalogue/{id}`.

The table name comes from `CATALOGUE_TABLE`. The service listens on port 3000.

Run `npm test` here before you deploy. Deploy from the repository root with `make deploy SERVICE=catalogue-api`.
