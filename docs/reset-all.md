# Reset the Village

In the Village, open **Settings → RESET ALL**. Review the deletion summary, type `RESET ALL`, and confirm. Export anything you want to keep before starting.

The reset stops workshop jobs, removes custom agents and their saved work, clears challenge attempts and checkpoints, and revokes workshop network approvals. The Village returns to Santa Claw only. The installed model, native runtime, and inference connection remain available.

Before cleanup, the app saves a private database backup at `reset-backups/RESET_ID.sqlite` inside the workshop data directory. This is separate from challenge checkpoints. Store backups privately.

## If the reset pauses

- **OpenClaw approval required.** In **OpenClaw Dashboard → Settings → Connections → Devices**, approve the matching local CLI request for this sandbox. Return to the Village to retry. New resets check this access before cleanup starts.
- **Cleanup already stopped.** Open Settings and use **Retry RESET ALL**. The app resumes the reset using its original backup. If OpenClaw reports that an agent is still running, allow its work to finish before retrying.

Use the [complete wipe procedure](../deploy/gb10/README.md#complete-wipe) to remove a dedicated Spark installation and its model cache.

## API

Send `POST /santa/api/installation/reset` with `{"confirm":"RESET ALL"}`. An accepted request returns HTTP 202. Use `GET` at the same path to check the phase and whether the Village is locked.
