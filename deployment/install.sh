#!/bin/bash
# Runs as root on Amazon Linux 2023, from a deliberately small upload bundle.
set -euo pipefail
umask 077
domain=${1:?API hostname required}
home_ip=${2:?Home IPv4 address required}
[[ "$domain" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || exit 2
[[ "$home_ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 2
[ "$(uname -m)" = aarch64 ] || { echo 'This installer requires ARM64.'; exit 1; }
[ -f /var/lib/hottest-bootstrap-complete ] || { echo 'EC2 bootstrap has not completed.'; exit 1; }
exec 9>/run/hottest-deploy.lock
flock -n 9 || { echo 'Another deployment is running.'; exit 1; }
bundle=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d /var/tmp/hottest-install.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT

# Pinned release and SHA256 from the publisher's checksums.txt.
# Newer PocketBase releases moved from GitHub to the author's release server.
version=0.43.0
archive="pocketbase_${version}_linux_arm64.zip"
curl --fail --location --retry 3 --connect-timeout 15 --max-time 180 \
  "https://ganigeorgiev.com/meta/pocketbase/pocketbase/download/v${version}/${archive}" -o "$work/$archive"
echo "81c07246885c3f257f6b325b65fb9658341e576bbb638cc0eedc1059849a169b  $work/$archive" | sha256sum --check
unzip -q "$work/$archive" pocketbase -d "$work"

getent group pocketbase >/dev/null || groupadd --system pocketbase
id pocketbase >/dev/null 2>&1 || useradd --system --gid pocketbase --home-dir /var/lib/pocketbase --shell /sbin/nologin pocketbase
install -d -o root -g root -m 0755 /opt/hottest100 /opt/hottest100/releases
install -d -o root -g root -m 0700 /etc/pocketbase
install -d -o pocketbase -g pocketbase -m 0700 /var/lib/pocketbase
release="/opt/hottest100/releases/$(date -u +%Y%m%dT%H%M%S)-$$"
install -d -m 0755 "$release"
install -m 0755 "$work/pocketbase" "$release/pocketbase"
cp -R "$bundle/backend/pb_hooks" "$bundle/backend/pb_migrations" "$release/"
chown -R root:root "$release"
find "$release" -type d -exec chmod 0755 {} +
find "$release" -type f ! -name pocketbase -exec chmod 0644 {} +

if [ ! -f /etc/pocketbase/pocketbase.env ]; then
  # Keep the settings encryption key across all code deployments.
  printf 'PB_ENCRYPTION_KEY=%s\nHOTTEST_FEED_KEY=%s\n' "$(openssl rand -hex 16)" "$(openssl rand -hex 32)" >/etc/pocketbase/pocketbase.env
fi
sed -i '/^PB_DOMAIN=/d' /etc/pocketbase/pocketbase.env
printf 'PB_DOMAIN=%s\n' "$domain" >>/etc/pocketbase/pocketbase.env
chmod 0600 /etc/pocketbase/pocketbase.env
set -a
source /etc/pocketbase/pocketbase.env
set +a
unset HOTTEST_LOCAL
export GOMEMLIMIT=256MiB

systemctl stop hottest-feed.timer 2>/dev/null || true
systemctl stop hottest-feed.service 2>/dev/null || true
systemctl stop pocketbase.service 2>/dev/null || true
echo 'Applying migrations to /var/lib/pocketbase. No backups are configured.'
# On failure leave the public service stopped; never run old code on a half-migrated DB.
runuser -u pocketbase -- env PB_ENCRYPTION_KEY="$PB_ENCRYPTION_KEY" GOMEMLIMIT=256MiB \
  "$release/pocketbase" migrate up --dir=/var/lib/pocketbase --hooksDir="$release/pb_hooks" \
  --migrationsDir="$release/pb_migrations" --encryptionEnv=PB_ENCRYPTION_KEY
runuser -u pocketbase -- env PB_ENCRYPTION_KEY="$PB_ENCRYPTION_KEY" \
  "$release/pocketbase" superuser ips "$home_ip" 127.0.0.1 ::1 \
  --dir=/var/lib/pocketbase --encryptionEnv=PB_ENCRYPTION_KEY --automigrate=false

if [ ! -f /etc/pocketbase/admin-created ]; then
  echo 'Create your PocketBase administrator (credentials stay on the SSH connection).'
  read -r -p 'Administrator email: ' admin_email
  [[ "$admin_email" == *@*.* ]] || { echo 'Enter a valid email.'; exit 1; }
  read -r -s -p 'Administrator password (15+ characters): ' admin_password
  echo
  read -r -s -p 'Repeat password: ' admin_repeat
  echo
  [ "${#admin_password}" -ge 15 ] && [ "$admin_password" = "$admin_repeat" ] || { echo 'Passwords must match and contain at least 15 characters. Rerun deployment.'; exit 1; }
  runuser -u pocketbase -- env PB_ENCRYPTION_KEY="$PB_ENCRYPTION_KEY" \
    "$release/pocketbase" superuser create "$admin_email" "$admin_password" \
    --dir=/var/lib/pocketbase --encryptionEnv=PB_ENCRYPTION_KEY --automigrate=false
  unset admin_password admin_repeat
  touch /etc/pocketbase/admin-created
fi

# Flip code only after successful migrations and administrator provisioning.
ln -sfn "$release" /opt/hottest100/current
install -m 0644 "$bundle/backend/pocketbase.service" /etc/systemd/system/pocketbase.service
install -d -m 0755 /usr/local/libexec
cat >/usr/local/libexec/hottest-feed-poll <<'EOF'
#!/bin/bash
set -euo pipefail
source /etc/pocketbase/pocketbase.env
curl --fail --silent --show-error --max-time 9 --output /dev/null \
  -X POST -H "X-Feed-Key: $HOTTEST_FEED_KEY" "https://$PB_DOMAIN/api/hottest/feed/poll"
EOF
chmod 0700 /usr/local/libexec/hottest-feed-poll
cat >/etc/systemd/system/hottest-feed.service <<'EOF'
[Unit]
Description=Poll ABC metadata for Hottest 100
After=pocketbase.service network-online.target
Requires=pocketbase.service
[Service]
Type=oneshot
ExecStart=/usr/local/libexec/hottest-feed-poll
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
EOF
cat >/etc/systemd/system/hottest-feed.timer <<'EOF'
[Unit]
Description=Trigger metadata polling every ten seconds
[Timer]
OnBootSec=30s
OnUnitInactiveSec=10s
AccuracySec=1s
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable pocketbase.service hottest-feed.timer
systemctl restart pocketbase.service
systemctl start hottest-feed.timer
sleep 3
systemctl is-active --quiet pocketbase.service
echo "PocketBase is running. HTTPS needs an A record for $domain pointing to this instance."
echo 'Daily security updates are enabled. No S3 bucket, backup jobs or IAM role were created.'
echo 'Old code releases remain under /opt/hottest100/releases; the database stays under /var/lib/pocketbase.'
