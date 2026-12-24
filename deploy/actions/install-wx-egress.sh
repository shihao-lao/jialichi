#!/bin/bash
# Run once as root with the dedicated Ed25519 public key on stdin.
set -euo pipefail
read -r type key comment
[[ $type == ssh-ed25519 && $comment == jlc-wx-egress && $key =~ ^[a-zA-Z0-9+/]{68}$ ]]
user=jlc-wx-egress
if ! id "$user" >/dev/null 2>&1; then
  useradd --system --create-home --home-dir /var/lib/jlc-wx-egress --shell /usr/sbin/nologin "$user"
fi
home=/var/lib/jlc-wx-egress
test "$(getent passwd "$user" | cut -d: -f6)" = "$home"
file=/etc/ssh/sshd_config
if ! grep -qx 'Match User jlc-wx-egress' "$file"; then
backup=$(mktemp)
cp "$file" "$backup"
cat >> "$file" <<'CONFIG'

# JLC WeChat upload relay
Match User jlc-wx-egress
    AllowTcpForwarding local
    AllowStreamLocalForwarding no
    PermitOpen servicewechat.com:443
    MaxSessions 0
    PasswordAuthentication no
    KbdInteractiveAuthentication no
CONFIG
/usr/sbin/sshd -t || { cat "$backup" > "$file"; exit 1; }
systemctl reload ssh || { cat "$backup" > "$file"; exit 1; }
unlink "$backup"
fi
install -d -o root -g root -m 755 "$home/.ssh"
printf 'restrict,port-forwarding,permitopen="servicewechat.com:443",command="/usr/sbin/nologin" %s %s %s\n' "$type" "$key" "$comment" > "$home/.ssh/authorized_keys"
chmod 644 "$home/.ssh/authorized_keys"
echo WX_EGRESS_READY
