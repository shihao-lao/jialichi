#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
dc() { docker compose --env-file .env.prod -f compose.prod.yaml "$@"; }
backup() {
  mkdir -p backups
  out="backups/$(date -u +%Y%m%dT%H%M%SZ)-$$.dump"
  dc exec -T db pg_dump -U postgres -d jialichi -Fc > "$out.part"
  dc exec -T db pg_restore --list < "$out.part" >/dev/null
  mv "$out.part" "$out"
  echo "$out"
}
dc config --quiet
case "${1:-}" in
  backup) backup ;;
  install|upgrade)
    docker volume inspect jialichi_production_data >/dev/null
    dc build api
    dc up -d --wait db
    current=$(dc exec -T db psql -XAt -U jlc -d jialichi -c "select count(*) from pg_tables where schemaname='public'")
    if [ "$1" = install ]; then
      [ "$current" = 0 ] || { echo "Existing tables detected. Use upgrade." >&2; exit 1; }
    else
      [ "$current" -gt 0 ] || { echo "Empty database. Verify volume." >&2; exit 1; }
      dc exec -T db psql -X -U jlc -d jialichi -c 'select name from migrations order by name'
      backup
    fi
    dc up -d --no-build --wait
    dc ps ;;
  *) echo "Usage: sh deploy/ops.sh install|upgrade|backup" >&2; exit 2 ;;
esac
