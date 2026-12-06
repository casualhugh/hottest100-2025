# EC2 deployment

Amazon Linux 2023 ARM64, t4g.nano, encrypted 8 GiB gp3 disk and an Elastic IP.
Only SSH from one home IPv4 address and public HTTP/HTTPS are permitted inbound.
No S3 bucket, backup service, IAM instance role, load balancer or NAT gateway is created.
The root disk and all database data are deleted when the instance is terminated.
Elastic IP, EC2 and disk charges apply while the resources exist; stopping EC2 does
not remove disk or address charges.

## 1. Create the AWS resources

Open [CloudFormation in Sydney](https://ap-southeast-2.console.aws.amazon.com/cloudformation/home?region=ap-southeast-2).
Choose **Create stack > With new resources (standard)**, then **Choose an existing
template > Upload a template file**. Select `deployment/ec2.cloudformation.json`.

Use these values:

| Field | Value |
| --- | --- |
| Stack name | `hottest100-api` |
| KeyName | `hottest100-admin` (already created in Sydney) |
| HomeIp | Your home public IPv4 address (without `/32`) |
| InstanceType | `t4g.nano` |
| SmtpPort | `465` for implicit TLS, or `587` if using STARTTLS; match PocketBase |
| Ami | Keep the Amazon Linux ARM64 default |

Keep the remaining stack options at their defaults, review the resources, and
submit. Once the stack is `CREATE_COMPLETE`, copy **Outputs > PublicIp**.
Stack completion means AWS resources exist; Linux initialisation may still be
running. The deployment script enables swap first, waits up to 15 minutes for
the bootstrap completion marker. It checks the marker even if an OOM-killed
cloud-init left a stale "running" status. If the original bootstrap failed,
it retries only after cloud-final and its user-data/package processes have stopped.

The template creates a dedicated VPC and public subnet. It needs no IAM capability
acknowledgement and creates no IAM role. The account launching it needs permissions
for CloudFormation, EC2/VPC and resolving the public AMI parameter in SSM.

## 2. Configure DNS

In Route 53, create/update the `api.hottest100game.com` **A record** to the
`PublicIp` output, with a short TTL such as 300 seconds. Do not use an alias record.
Remove a stale AAAA record if it points elsewhere: this setup is IPv4 only.
If you use restrictive CAA records, permit Let's Encrypt (`letsencrypt.org`).

DNS must point to this instance before HTTPS certificate issuance can succeed.
PocketBase manages issuance and renewals using ports 80/443; port 8090 stays closed.

## 3. Upload and start PocketBase

From the repository root in PowerShell (replace `YOUR_ELASTIC_IP` and
`YOUR_HOME_PUBLIC_IP` with your actual addresses):

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\deployment\deploy.ps1 -InstanceIp YOUR_ELASTIC_IP -HomeIp YOUR_HOME_PUBLIC_IP
```

This bypass applies only to that PowerShell process; it does not change your
Windows execution policy. `-KeyPath` optionally selects a different private key.
The default is `$env:USERPROFILE\.ssh\hottest100-admin.pem`, falling back to the
gitignored repository-root key if that file is absent. Keeping the key outside
the project avoids inherited workspace reader permissions that OpenSSH rejects.

The first SSH connection asks you to confirm the host fingerprint. Verify it
against the ED25519 host key fingerprint shown in **EC2 > instance > Actions >
Monitor and troubleshoot > Get system log**, between `SSH HOST KEY FINGERPRINTS`.
Do not bypass a changed host key warning. A genuine replacement instance will
have new keys; verify those before removing an old known-hosts entry.

The first deployment prompts for your administrator email and password over SSH.
It does not reset these credentials on subsequent deployments. Use a password
manager and a unique password of at least 15 characters.

The script uploads only JavaScript hooks/migrations, the systemd service, the
installer and OS setup/recovery scripts. It excludes private keys, `.env`, catalogue data, local databases,
local executables and the rest of the repository. Linux scripts are converted
to LF and the uploaded bundle is SHA256 checked before installation.

The installer downloads **PocketBase 0.43.0 Linux ARM64**, verifies a pinned
publisher checksum, creates a service account, migrates the intended annual
database, restricts superusers to the supplied home IP and loopback, and starts
PocketBase. It also installs a lightweight ten-second feed polling timer; the
event's `feed_enabled` setting still controls real feed processing.

Then check:

```powershell
Invoke-RestMethod https://api.hottest100game.com/api/health
Invoke-RestMethod https://api.hottest100game.com/api/hottest/config
```

Open [the administrator dashboard](https://api.hottest100game.com/_/).
Import the catalogue using `utils/import-catalogue.mjs` as described in the root
README, configure OAuth, verify event dates/rules, and enable the real feed when
ready. `HOTTEST_LOCAL` is never enabled by this deployment.

## Email-code sign-in

Deploy the updated backend first, then rebuild/redeploy the frontend. The additive
email-login migration enables OTP for `users`, with eight-digit single-use codes
lasting ten minutes. Existing Google credentials, accounts and votes are retained.

In PocketBase **Settings > Mail settings**, enable SMTP with:

| Field | Brevo setting |
| --- | --- |
| Host | `smtp-relay.brevo.com` |
| Port | `465` |
| TLS/SSL | Enabled (implicit TLS for port 465) |
| Username | The SMTP login shown in Brevo |
| Password | A Brevo SMTP key, not an API key |
| Sender address | Your Brevo-verified address, e.g. `login@hottest100game.com` |
| Sender name | `Hottest 100 The Game` |

Sender name/address may be under PocketBase's application settings depending on
the dashboard section. Send a test email before testing actual sign-in. Your EC2
security group needs outbound TCP 465; keep its inbound rules unchanged.
If you already use port 587/STARTTLS, keep that configuration and allow outbound
587 instead; PocketBase's implicit TLS switch is for port 465.

In **Collections > users > Options**, OTP should be enabled by migration; leave
MFA disabled so Google and email codes are independent alternatives. Keep the
existing users create rule `@request.context = "oauth2"`: never make it public.
The server's OTP request hook provisions missing accounts without issuing a token
or trusting client-supplied account fields. It reuses existing email/Google accounts.
If SMTP is disabled, it refuses requests without creating pending accounts.

Requests are limited per IP and email address. The frontend waits sixty seconds
between resends, accepts one-time-code autofill, and reminds users to check junk
or spam after requesting a code. Treat requests as attempts: SMTP acceptance does
not guarantee inbox delivery, and provider quota/anti-spam rules still apply.
Brevo's free quota is shared by sign-in codes, resends, tests and other app email.
Keep Google available as an alternative. No email service credentials go into git
or frontend environment variables.

New email accounts start with the display name `Player`; users can change it from
their party settings. Guest memberships/votes use the same recovery/transfer flow
as Google sign-in. Test this from a real mobile browser before launch.

## Later code deployments

Run the same PowerShell command. The database and settings encryption key are
kept in `/var/lib/pocketbase` and `/etc/pocketbase`, outside the code releases.
The application briefly stops while migrations are applied. If a migration fails,
the service stays stopped for inspection rather than running mismatched code.
There is no automatic schema rollback and there are no backups.

Old code releases stay under `/opt/hottest100/releases`. They are small but should
be cleaned up manually over time; only keep releases you still need. This does
not replace the database and settings when migrating to an entirely new instance.

To regenerate the CloudFormation file after editing `bootstrap.sh`:

```powershell
node deployment/build-template.mjs
```

Changing user data on an existing instance is not an OS configuration update
mechanism; cloud-init normally runs once. Apply later OS setup changes explicitly.
When updating only HomeIp or InstanceType in CloudFormation, select **use existing
value** for the resolved AMI parameter so an AMI change does not replace the VM.
Inspect the change set for replacements before executing it.

## Home IP changes

Update the CloudFormation stack's **HomeIp** parameter to your new public IPv4
address, keeping the existing template and other values. This changes the SSH rule.
Then rerun `deploy.ps1 -InstanceIp YOUR_ELASTIC_IP -HomeIp YOUR_NEW_HOME_IP` to also
update PocketBase's superuser allowlist. Supply the actual address, not a subnet.
If you edit the security group directly instead, remember that a later stack
update may overwrite that manual change.

## Security and operations

- SSH is key-only; root SSH login is disabled. The `ec2-user` account retains
  sudo so you can administer the machine. No long-lived AWS keys are installed.
- IMDSv2 is required, metadata hop limit is one, and the PocketBase service is
  blocked from accessing metadata. No application IAM role is attached.
- PocketBase runs as an unprivileged user with only the capability to bind low
  ports. Code is root-owned; the service can write only its state and private tmp.
- Settings secrets are encrypted with a locally generated key. This is not a
  backup: deleting this VM loses both the database and key.
- Rate limits are enabled by the existing migrations. Superuser API access is
  IP-restricted; enable superuser MFA after setting up a working SMTP provider.
- Outbound TCP 80/443 is allowed for updates, OAuth, certificates and the feed.
  VPC-provided DNS/time services are reachable. The template also permits the
  selected `SmtpPort` outbound (465 by default). No inbound SMTP is permitted.
  For a server created from the earlier template, open EC2 > instance > Security >
  security group > Outbound rules > Edit outbound rules, and add Custom TCP on
  the port used by PocketBase, destination `0.0.0.0/0`. This works immediately
  without rebooting. Keep the existing outbound HTTP/HTTPS rules. The next time
  you update the CloudFormation template, set `SmtpPort` to match this manual rule.
- Journals are bounded to 100 MiB on disk and seven days. Daily security updates
  run around 03:00/04:00 Melbourne time depending on daylight saving. They do not
  automatically reboot or guarantee that every running process uses patched code;
  inspect results and schedule needed service restarts/reboots before the event.
- 1 GiB swap on the encrypted root disk helps memory spikes. `GOMEMLIMIT=256MiB`
  is a Go soft target, not a hard memory cap. Load-test before countdown day and
  move to `t4g.micro` if memory or latency warrants it.
- CPU credits use **standard** mode to prevent surplus credit charges. Once
  earned credits are exhausted the instance is throttled, so rehearse sustained
  traffic before deciding whether this is sufficient for the event.
- AWS account MFA and recovery settings remain account-level responsibilities.
  Optional paid services such as GuardDuty/Inspector/WAF are not enabled here.

Useful commands after connecting with `ssh -i .\hottest100-admin.pem ec2-user@YOUR_ELASTIC_IP`:

```sh
sudo systemctl status pocketbase hottest-feed.timer hottest-security-update.timer
sudo journalctl -u pocketbase -n 100 --no-pager
sudo journalctl -u hottest-feed.service -n 30 --no-pager
sudo journalctl -u hottest-security-update.service -n 30 --no-pager
sudo systemctl restart pocketbase
free -h
df -h
```

For CLI superuser maintenance, stop the service, load the root-only environment,
and use the same data directory/encryption key as the service. For example:

```sh
sudo systemctl stop hottest-feed.timer pocketbase
sudo bash
set -a
source /etc/pocketbase/pocketbase.env
set +a
unset HOTTEST_LOCAL
/opt/hottest100/current/pocketbase superuser ips YOUR_NEW_HOME_IP 127.0.0.1 ::1 --dir=/var/lib/pocketbase --encryptionEnv=PB_ENCRYPTION_KEY --automigrate=false
exit
sudo systemctl start pocketbase hottest-feed.timer
```

## Song rule suggestions

Deploy the backend to apply the `rule_suggestions` migration and install its public
submission route, then deploy the frontend through Amplify. The home page has a
"Suggest a song rule" form using the current year's imported official songs. No
sign-in is required. The backend accepts at most five submissions per minute per
IP, ignores exact duplicate song/rule submissions and keeps suggestions private.

Suggestions close exactly seven days before the active event's `starts_at`, using
server time. Disabled, live or finished events do not accept suggestions. Updating
the event start time also updates the deadline; no timer or yearly code change is
needed. The frontend displays the deadline in the visitor's local timezone.

Review submissions in the PocketBase `rule_suggestions` collection, expanding the
`song` relation to see its artist/title. Submissions start as `pending`. To use a
suggestion, update the corresponding song's `game_rule` and mark the suggestion
`accepted`; use `rejected` for others. Changing review status alone never publishes
a rule. Keep your local rules CSV in sync with accepted changes before regenerating
catalogue files; a bundled static catalogue can retain older rules.

## End of season

Export/deploy the frontend's finished-event snapshot before removing the backend
(see the root README). EC2 termination protection is enabled against accidental
deletion: disable it in EC2 before deleting the CloudFormation stack. Deleting
the stack then deletes the VM, database disk, security group/network and releases
the Elastic IP. It does not change your manually managed Route 53 record; remove
that record so it cannot point at an address reassigned to somebody else.

## Verification scope

The Windows packaging path can be exercised without any network mutations:

```powershell
.\deployment\deploy.ps1 -InstanceIp 192.0.2.1 -HomeIp 203.0.113.10 -PackageOnly
```

This does not establish that CloudFormation or systemd works in your account.
Validate the stack in AWS, inspect cloud-init/service logs and check the real
HTTPS health/config endpoints after launch. OS package updates do not update
the pinned PocketBase binary; review application security releases separately.
