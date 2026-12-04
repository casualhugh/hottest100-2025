#!/bin/bash
# Recover the original nano bootstrap without replacing the VM or its data.
set -euo pipefail
cd "$(dirname "$0")"
echo 'Enabling swap before waiting for the initial OS setup...'
bash ./bootstrap.sh --swap-only
# An OOM-killed cloud-final can leave cloud-init's status permanently "running",
# even after its surviving user-data child finishes. Our last-step marker is the
# relevant readiness signal, so inspect it repeatedly instead of status --wait.
for ((elapsed=0; elapsed<900; elapsed+=3)); do
  if [ -f /var/lib/hottest-bootstrap-complete ]; then
    echo 'OS setup is ready (completion marker verified).'
    exit 0
  fi
  state=$(systemctl show cloud-final.service --property=ActiveState --value)
  if [[ "$state" = failed || "$state" = inactive ]]; then
    # The service can fail while a child package updater survives. Do not race it.
    if ! pgrep -f '/var/lib/cloud/.*scripts/part-' >/dev/null && ! pgrep -x dnf >/dev/null; then
      break
    fi
  fi
  if ((elapsed % 15 == 0)); then
    echo "Waiting for OS setup: ${elapsed}s elapsed; cloud-final=$state (limit 900s)."
  fi
  sleep 3
done
if [ "$elapsed" -ge 900 ]; then
  echo 'Initial setup has not finished. Not starting a second package updater.'
  tail -n 40 /var/log/cloud-init-output.log
  exit 1
fi
# Only retry once the service and its user-data/package processes have stopped.
# Do not reset cloud-init state or rerun unrelated cloud-init modules.
if [ ! -f /var/lib/hottest-bootstrap-complete ]; then
  echo 'Initial setup did not complete. Retrying the corrected bootstrap with swap enabled...'
  bash ./bootstrap.sh
fi
test -f /var/lib/hottest-bootstrap-complete
echo 'OS setup is ready.'
