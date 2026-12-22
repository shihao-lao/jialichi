#!/bin/bash
# Run as root from a reviewed copy of deploy/actions after bootstrap.
set -euo pipefail
umask 077
test "$EUID" = 0
keys=/root/.ssh/authorized_keys
test "$(grep -Ec '^restrict,command="/usr/local/sbin/(jlc-receive develop|jlc-develop)" ssh-ed25519 .* jlc-actions-develop$' "$keys")" = 1
bash -n develop.sh
caddy validate --config preview.Caddyfile --adapter caddyfile
docker image inspect jialichi-api:private-offline >/dev/null
install -d -m755 /etc/jlc-preview /srv/jlc-preview
install -m644 preview.Caddyfile unpack.py /etc/jlc-preview/
install -m700 develop.sh /usr/local/sbin/jlc-develop
docker image inspect jialichi-api:private-offline -f '{{.Id}}' > /etc/jlc-preview/image
echo '59b56581e62b92258abdb2544dd2a0f2073164b97d335df4cd734f5e4101f5f2  package-lock.json' > /etc/jlc-preview/lock.sha256
install -m644 jlc-*.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now jlc-preview
systemctl enable jlc-test-inbox
systemctl is-active jlc-preview
sed -i '/ jlc-actions-develop$/s|^restrict,command="/usr/local/sbin/jlc-receive develop"|restrict,command="/usr/local/sbin/jlc-develop"|' "$keys"
grep -q '^restrict,command="/usr/local/sbin/jlc-develop" ' "$keys"
echo PREVIEW_READY
