# Workshop operations

## Check the service

Run these checks on the Spark or Brev GPU VM that hosts the default terminal installation.

```bash
systemctl --user status santa-claw-gb10 --no-pager
curl -sS http://127.0.0.1:4310/santa/api/ready
```

The readiness endpoint returns HTTP 200 when the database, model, and OpenShell are ready. If a dependency is unavailable, inspect the service log with `journalctl --user -b -u santa-claw-gb10 -n 40 --no-pager`. Substitute the saved port and unit name for a separate installation.

## Updates

Wait for jobs and runtime setup to finish. Back up the workshop database using SQLite’s backup API or `VACUUM INTO`. Keep backups private.

Run the following from the default terminal-install checkout. The last two commands use the saved service settings.

```bash
git pull --ff-only
npm ci --ignore-scripts
npm test
npm run build
(
  set -a
  . "$HOME/.config/santa-claw-gb10/workshop.env"
  npm run verify:gb10 && npm run service:reload
)
```

To stage an update from another checkout, set `SANTA_LIVE` to the installed checkout and `SANTA_DATA` to its data directory. Run `bash deploy/release.sh` to preview, then add `--apply` to build, test, back up, and reload the service. Keep the same data directory across updates.

## Between attendees

Use **Export** to save agents and outputs. A challenge checkpoint reset restores one attempt. [RESET ALL](reset-all.md) clears the whole workshop and keeps the installed runtime.

A fresh installation starts with a new workshop database and native credentials. Follow the [Spark quick start](../deploy/gb10/README.md), [Brev GPU guide](brev-rtx-install.md), or [Brev CPU Launchable guide](brev-launchable.md). Use the documented cleanup before deleting a Spark checkout so its sandbox and services are removed in the right order. Configure Telegram and other private integrations on the replacement instance.

## Verify the workshop image

Before handing an instance to attendees, open both dashboards, deploy a test Claw, run a tool call, verify an OpenShell block and approval, and check the Gift Scanner. If using Telegram, verify the approval flow with the paired operator. Test the chosen reset procedure and confirm the Village is ready for the next attendee.
