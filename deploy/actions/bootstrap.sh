#!/bin/bash
set -euo pipefail
umask 077
trap 'echo "JLC setup failed at line $LINENO" >&2' ERR
[[ $EUID == 0 && $(uname -m) == x86_64 ]]
for env in develop production; do
  # Windows OpenSSH writes CRLF. Normalize before strict validation and install.
  sed -i 's/\r$//' "$env.pub"
  ssh-keygen -lf "$env.pub"
  [[ $(wc -l < "$env.pub") == 1 ]]
  grep -Eq "^ssh-ed25519 [A-Za-z0-9+/=]+ jlc-actions-$env$" "$env.pub"
done
if ! docker compose version >/dev/null 2>&1; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-remove docker.io docker-compose-v2
fi
systemctl enable --now docker
base=/opt/jialichi-private
if [[ ! -e $base ]]; then
  if docker volume inspect jialichi-private_data >/dev/null 2>&1; then
    echo 'Private volume exists without its configuration' >&2
    exit 1
  fi
  mkdir -m 700 "$base"
  {
    echo "PG_ADMIN_PASSWORD=$(openssl rand -hex 32)"
    echo "DB_PASSWORD=$(openssl rand -hex 32)"
    printf 'WX_APP_ID=\nWX_SECRET=\n'
  } > "$base/.env.private"
  touch "$base/.jlc-private-v1"
fi
[[ ! -L $base && -f $base/.jlc-private-v1 && -s $base/.env.private ]]
install -d -m 700 "$base/actions/deploy" /root/.ssh
install -m 644 deploy/init.sql "$base/actions/deploy/"
install -m 600 compose.private.yaml "$base/actions/"
install -m 700 deploy/actions/receive.sh /usr/local/sbin/jlc-receive
keys=/root/.ssh/authorized_keys
touch "$keys"
chmod 600 "$keys"
for env in develop production; do
  line="restrict,command=\"/usr/local/sbin/jlc-receive $env\" $(cat "$env.pub")"
  if [[ $env == develop && -x /usr/local/sbin/jlc-develop ]]; then
    line="restrict,command=\"/usr/local/sbin/jlc-develop\" $(cat "$env.pub")"
  fi
  grep -qxF "$line" "$keys" || printf '\n%s\n' "$line" >> "$keys"
done
echo 'JLC DEPLOY KEYS READY'
