#!/bin/sh
set -eu

echo "==> Running database migrations and startup seeders..."
node apps/api/dist/scripts/bootstrap.js

echo "==> Starting API server..."
exec node apps/api/dist/server.js
