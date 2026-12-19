#!/bin/bash
# Root-owned forced command. No uploaded scripts, Compose files or image tags.
set -euo pipefail
umask 077
[[ ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ ([a-f0-9]{40})\ ([a-f0-9]{64})$ ]] || exit 64
sha=${BASH_REMATCH[1]}
digest=${BASH_REMATCH[2]}
exec 9>/run/lock/jialichi-actions.lock
flock -w 600 9
case "$1" in
  develop)
    cd /opt/jialichi-private/actions
    envfile=../.env.private
    compose=compose.private.yaml
    if docker image inspect jialichi-db:private-offline >/dev/null 2>&1; then
      export JLC_DB_IMAGE=jialichi-db:private-offline
    fi ;;
  production)
    cd /opt/jialichi
    envfile=.env.prod
    compose=compose.prod.yaml
    docker volume inspect jialichi_production_data >/dev/null ;;
  *) exit 64 ;;
esac
test -s "$envfile"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
image="jlc-$1:$sha"
printf 'services:\n  api:\n    image: %s\n' "$image" > "$tmp/image.yaml"
dc() { docker compose --env-file "$envfile" -f "$compose" -f "$tmp/image.yaml" "$@"; }
dc config --quiet
head -c 400M > "$tmp/rootfs.gz"
echo "$digest  $tmp/rootfs.gz" | sha256sum -c -
gzip -t "$tmp/rootfs.gz"
docker import --change 'USER node' --change 'WORKDIR /srv' \
  --change 'ENV NODE_ENV=production HOST=0.0.0.0' \
  --change 'CMD ["/usr/local/bin/node","dist/main.js"]' "$tmp/rootfs.gz" "$image"
if [[ $1 == production ]]; then
  # Only upgrade an initialized, running production stack.
  test -n "$(dc ps -q web)"
  test -n "$(dc ps -q db)"
  sh deploy/ops.sh backup
else
  dc up -d --no-build --wait --wait-timeout 150 db
fi
old=$(dc ps -q api)
previous=
if [[ -n $old ]]; then previous=$(docker inspect -f '{{.Config.Image}}' "$old"); fi
if ! dc up -d --no-build --no-deps --pull never --wait --wait-timeout 150 api; then
  echo 'API health check failed. Inspect logs and verify DB compatibility before rollback.' >&2
  exit 1
fi
if [[ $1 == develop ]]; then
  [[ $(dc port api 3409) == 127.0.0.1:3409 ]]
fi
printf '%s\n' "$image" > .actions-current
printf '%s\n' "$previous" > .actions-previous
echo "$1 $sha healthy"
