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
      # 007 adds a unique membership constraint. Keep the previous API running
      # until conflicting legacy memberships have been resolved by their owners.
      conflicts=$(dc exec -T db psql -XAt -v ON_ERROR_STOP=1 -U jlc -d jialichi -c 'select count(*) from (select uid from family_members group by uid having count(*) > 1) duplicates')
      if [ "$conflicts" != 0 ]; then
        echo "Upgrade stopped: $conflicts users belong to multiple families. Resolve memberships before migration 007." >&2
        exit 1
      fi
    fi
    dc up -d --no-build --wait
    dc ps ;;
  *) echo "Usage: sh deploy/ops.sh install|upgrade|backup" >&2; exit 2 ;;
esac
