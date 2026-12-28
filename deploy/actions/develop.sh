#!/bin/bash
# Forced command for the develop key only. Never run uploaded shell or Compose files.
set -euo pipefail
umask 077
[[ $SSH_ORIGINAL_COMMAND =~ ^preview\ ([a-f0-9]{40})\ ([a-f0-9]{64})$ ]] || exit 64
sha=${BASH_REMATCH[1]}
digest=${BASH_REMATCH[2]}
exec 9>/run/lock/jialichi-actions.lock
flock -w 120 9
cd /opt/jialichi-private/actions
root=/srv/jlc-preview
tmp=$(mktemp -d)
cid=
cleanup() {
  if [[ -n $cid ]]; then docker rm "$cid" >/dev/null || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
echo "Receiving develop $sha"
timeout 240 head -c 16M > "$tmp/bundle.tar"
echo "$digest  $tmp/bundle.tar" | sha256sum -c -
src=$tmp/src
python3 -I /etc/jlc-preview/unpack.py "$tmp/bundle.tar" "$src"
# This offline runtime contains Node 24, pg and sharp. Refresh it on lock changes.
base=$(cat /etc/jlc-preview/image)
(cd "$src" && sha256sum -c /etc/jlc-preview/lock.sha256)
for path in dist/{api,auth,db,diary,dishes,family,main,meals,wishes}.js server/migrations/{001..011}.sql site/{index.html,guide/index.html,feedback/index.html,server/inbox.py}; do
  test -s "$src/$path"
done
chmod -R a+rX "$src"
image=jlc-develop:$sha
cid=$(docker create --network none "$base")
docker cp "$src/dist" "$cid:/srv/"
docker cp "$src/server" "$cid:/srv/"
docker commit "$cid" "$image"
export JLC_DB_IMAGE=jialichi-db:private-offline
dc() { docker compose --env-file ../.env.private -f compose.private.yaml "$@"; }
old=$(dc ps -q api)
previous=
if [[ -n $old ]]; then previous=$(docker inspect -f '{{.Config.Image}}' "$old"); fi
dc up -d --no-build --pull never --wait --wait-timeout 90 db
dc exec -T db pg_dump -U postgres -Fc jialichi > "$tmp/test.dump"
dc exec -T db pg_restore --list < "$tmp/test.dump" >/dev/null
existing=$(dc exec -T db psql -XAt -v ON_ERROR_STOP=1 -U jlc -d jialichi -c "select to_regclass('public.family_members') is not null")
if [[ $existing == t ]]; then
  test "$(dc exec -T db psql -XAt -v ON_ERROR_STOP=1 -U jlc -d jialichi -c 'select count(*) from (select family_id from family_members group by family_id having count(*)>10) oversized')" = 0 || { echo '009 blocked: oversized test family' >&2; exit 1; }
fi
mv "$tmp/test.dump" .before-deploy.dump

release=$(mktemp -d "$root/build.XXXXXXXX")
mv "$src/site/server/inbox.py" "$release/inbox.py"
rmdir "$src/site/server"
mv "$src/site" "$release/site"
echo "$sha" > "$release/site/version.txt"
chmod 755 "$release"
chmod 644 "$release/site/version.txt"
prior=$(readlink "$root/current" || true)
activate() {
  ln -s "$1" "$tmp/link"
  mv -Tf "$tmp/link" "$root/current"
  systemctl restart jlc-test-inbox
}
start_api() {
  JLC_API_IMAGE="$1" dc up -d --no-build --no-deps --pull never --wait --wait-timeout 100 api
}
rollback() {
  trap - ERR
  set +e
  if [[ -n $prior ]]; then activate "$prior"; else unlink "$root/current"; systemctl stop jlc-test-inbox; fi
  if [[ -n $previous ]]; then start_api "$previous"; fi
  exit 1
}
trap rollback ERR
start_api "$image"
test "$(dc exec -T db psql -XAt -v ON_ERROR_STOP=1 -U jlc -d jialichi -c 'select name from migrations order by name')" = "$(printf '%s.sql\n' {001..011})"
test "$(dc port api 3409)" = 127.0.0.1:3409
curl -fsS --max-time 5 http://127.0.0.1:3409/ready | grep -F '"ok":true'
activate "$release"
url=http://127.0.0.1:18763
for path in index.html guide/index.html feedback/index.html home.css home.js cook.js feedback.js version.txt; do
  curl -fsS --max-time 5 "$url/$path" | cmp - "$release/site/$path"
done
for i in {1..10}; do
  status=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 -X POST "$url/api/feedback")
  if [[ $status == 403 ]]; then break; fi
  sleep 1
done
test "$status" = 403
test "$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "$url/v1/me")" = 401
trap - ERR
echo "$image" > .actions-current
echo "$previous" > .actions-previous
echo "$prior" > .site-previous
echo "develop $sha API, database, website and feedback healthy"
