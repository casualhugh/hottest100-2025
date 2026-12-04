#!/bin/bash
# EC2 user data: infrastructure only. deploy.ps1 installs the application later.
set -euo pipefail
umask 077
# Provision swap BEFORE dnf: package updates can exhaust a nano's 512 MiB RAM.
# Swap is on the encrypted root disk, not a substitute for enough physical RAM.
if ! swapon --show=NAME --noheadings | grep -qx /swapfile; then
  if [ ! -f /swapfile ]; then
    dd if=/dev/zero of=/swapfile bs=1M count=1024 status=none
    chmod 0600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile
fi
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
if [ "${1:-}" = --swap-only ]; then
  echo 'Swap is ready:'
  free -m
  exit 0
fi

# Elastic IP association can lag the start of user data by a few seconds.
for attempt in {1..10}; do
  if dnf upgrade --releasever=latest -y; then break; fi
  if [ "$attempt" -eq 10 ]; then exit 1; fi
  sleep 5
done
# AL2023 already includes curl-minimal; do not install the conflicting full curl.
dnf install -y unzip tar openssl

install -d -m 0755 /etc/ssh/sshd_config.d /etc/systemd/journald.conf.d
# Use an early filename: OpenSSH uses the first value it reads.
cat >/etc/ssh/sshd_config.d/00-hottest100.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
X11Forwarding no
AllowAgentForwarding no
MaxAuthTries 3
LoginGraceTime 30
EOF
/usr/sbin/sshd -t
systemctl reload sshd

cat >/etc/systemd/journald.conf.d/hottest100.conf <<'EOF'
[Journal]
SystemMaxUse=100M
RuntimeMaxUse=30M
MaxRetentionSec=7day
EOF
systemctl restart systemd-journald

# AL2023 repositories are version locked; latest is intentional for patching.
# No automatic reboot; check the running kernel after updates.
cat >/etc/systemd/system/hottest-security-update.service <<'EOF'
[Unit]
Description=Install Amazon Linux security updates
Wants=network-online.target
After=network-online.target
[Service]
Type=oneshot
ExecStart=/usr/bin/dnf upgrade --releasever=latest --security -y
Nice=10
EOF
cat >/etc/systemd/system/hottest-security-update.timer <<'EOF'
[Unit]
Description=Daily Amazon Linux security updates (early morning Australia)
[Timer]
OnCalendar=*-*-* 17:00:00 UTC
RandomizedDelaySec=15m
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now hottest-security-update.timer
touch /var/lib/hottest-bootstrap-complete
