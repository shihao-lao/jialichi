#!/bin/bash
# Run from the verified upload directory. Never use the production volume.
set -euo pipefail
umask 077
. /etc/os-release
[[ $EUID == 0 && $ID == ubuntu && $(uname -m) == x86_64 ]] || {
  echo 'Expected root on Ubuntu x86_64.' >&2
  exit 1
}
exec 9>/run/lock/jialichi-private.lock
flock -n 9 || { echo 'Another deployment is running.' >&2; exit 1; }
base=/opt/jialichi-private
if [[ -L $base || ( -e $base && ! -f $base/.jlc-private-v1 ) ]]; then
  echo "Unrecognized $base. Stopping without overwriting it." >&2
  exit 1
fi
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1 || ! docker buildx version >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update
  apt-get install -y --no-remove docker.io docker-compose-v2 docker-buildx openssl
fi
systemctl enable --now docker
docker info >/dev/null
if [[ ! -e $base ]]; then
  volumes=$(docker volume ls -q)
  projects=$(docker ps -aq --filter label=com.docker.compose.project=jialichi-private)
  if grep -qx jialichi-private_data <<<"$volumes" || [[ -n $projects ]]; then
    echo 'Existing private database or containers found. Check their configuration first.' >&2
    exit 1
  fi
  mkdir -m 700 "$base"
  admin_password=$(openssl rand -hex 32)
  app_password=$(openssl rand -hex 32)
  {
    echo "PG_ADMIN_PASSWORD=$admin_password"
    echo "DB_PASSWORD=$app_password"
    printf 'WX_APP_ID=\nWX_SECRET=\n'
  } > "$base/.env.private"
  touch "$base/.jlc-private-v1"
fi
[[ -s $base/.env.private ]] || { echo 'Missing private database credentials.' >&2; exit 1; }
release=$(mktemp -d "$base/release.XXXXXXXX")
tar -xzf app.tgz --exclude=work/private-images.tar -C "$release"
offline=false
if [[ -f work/private-images.tar ]]; then
  offline=true
  export JLC_API_IMAGE=jialichi-api:private-offline
  export JLC_DB_IMAGE=jialichi-db:private-offline
  docker image load -i work/private-images.tar
fi
cd "$release"
chmod 755 server/migrations
chmod 644 deploy/init.sql server/migrations/*.sql
dc() { docker compose --env-file "$base/.env.private" -f compose.private.yaml "$@"; }
dc config --quiet
if [[ $offline == true ]]; then
  dc up -d --pull never --no-build --wait --wait-timeout 150
else
  dc build api
  dc up -d --no-build --wait --wait-timeout 150
fi
dc ps
[[ $(dc port api 3409) == 127.0.0.1:3409 ]]
count=$(dc exec -T db psql -XAt -U jlc -d jialichi -c 'select count(*) from migrations')
files=(server/migrations/*.sql)
[[ $count == ${#files[@]} ]]
ln -sfnT "$release" "$base/current"
echo "PRIVATE API READY | 127.0.0.1:3409 | HTTP 401 AUTH_REQUIRED | migrations: $count"
