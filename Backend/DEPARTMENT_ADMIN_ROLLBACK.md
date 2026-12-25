# Department administrator release: rollback procedure

This procedure covers rolling the backend back from the department
administrator release (department roles, CMS operation tracking, approval
workflow) to the code before it. It **adds to** the repository rollback runbook,
`ROLLBACK.md`. It does not replace it. Every requirement in `ROLLBACK.md` §10
"Permanent data-preservation requirements" and in `Backend/STAGING.md` still
applies, in particular:

- a fresh backup before any change;
- a database-level integrity baseline;
- credentials entered only through `Read-Host -AsSecureString`;
- the exact cluster and database target check;
- a fresh, timestamped evidence directory.

The procedure **never deletes data**. Every database step below can be reversed.

## Why a plain code rollback is not enough

The release adds records that older code does not understand.

| Stored data | What older code would do with it | Handling |
|---|---|---|
| CMS revisions with `state: 'pending'` or `state: 'abandoned'` | Lists them in revision history, allows restoring them, and counts their version numbers. An abandoned revision describes content that was **never published**. | Settle the pending ones, then hide both kinds (steps 3 and 4). |
| Approval requests with `status: 'applying'` | Ignores the collection, so an interrupted approval stays unsettled. | Settle them before the code rollback (step 3). |
| `recentOperationIds`, `fenceEpoch`, `revisionCounter`, `draftSectionMeta` on content and settings documents; `targetFenceEpoch` on approval requests | Older schemas ignore these unknown fields and leave them in place. | No action. The current code relies on them again after a roll-forward. |
| Department roles and accounts | Older code has no department permission cap and no department route guards. | Disable department accounts (step 1). |
| Media fields (`department`, `visibility`, `sharedWithDepartments`, `sharedBy`, `sharedAt`) | Ignored. | No action. |

## Procedure

Work through these steps in order. Record each command's output in the evidence directory.

1. **Stop department activity.**
   - Disable every department administrator account (`finance_admin`,
     `marketing_admin`, `hr_admin`, `blog_editor`) using the existing
     account-disabling procedure, which also invalidates refresh tokens.
   - Do not change any `super_admin` or `admin` account.
   - Ask the core administrators to stop publishing until step 6 is complete.

2. **Wait out the operation lease.** Wait at least 10 minutes
   (`OPERATION_LEASE_MS`) after the last write, so that no operation is still
   inside its lease.

3. **Settle interrupted operations with the current code still deployed.**
   - Run one recovery cycle. A server start does this; so does the periodic
     scheduler (`RECOVERY_INTERVAL_MS`).
   - Then confirm that both of these queries return **0**:
     - `db.contentrevisions.countDocuments({ state: 'pending' })`
     - `db.changerequests.countDocuments({ status: 'applying' })`
   - Recovery fences any operation whose write did not land, so a delayed
     write cannot land after this point.
   - Do not continue while either count is above 0. Investigate first.

4. **Hide abandoned revisions from older code (reversible).** Use a dry-run
   count first, then run the update against the verified target only.

   ```js
   // Dry run
   db.contentrevisions.countDocuments({ state: { $in: ['pending', 'abandoned'] } })
   // Apply: the original content type is kept in a separate field
   db.contentrevisions.updateMany(
     { state: { $in: ['pending', 'abandoned'] }, contentType: { $not: /::hidden$/ } },
     [{ $set: { hiddenFromContentType: '$contentType', contentType: { $concat: ['$contentType', '::hidden'] } } }]
   )
   ```

   - Older code queries revisions by `contentType`, so these rows no longer
     appear in its history, restore or version numbering.
   - Committed revisions and historical revisions (those with no `state`)
     are not touched, so the full published history stays visible.

5. **Roll back the application code** following `ROLLBACK.md`.

6. **Verify.**
   - Core administrators can log in, edit, publish and restore.
   - The public CMS and settings endpoints respond as before.
   - Revision history shows no abandoned rows.

## Rolling forward again

1. **Deploy the current code.**

2. **Reverse step 4** (optional; the rows are hidden either way, because the
   current code also hides `pending` and `abandoned` revisions):

   ```js
   db.contentrevisions.updateMany(
     { hiddenFromContentType: { $exists: true } },
     [{ $set: { contentType: '$hiddenFromContentType' } }, { $unset: 'hiddenFromContentType' }]
   )
   ```

3. **No version clash is possible.** Revision version numbers are reserved
   from the larger of the document's `revisionCounter` and the highest
   existing version. Revisions published by older code in the meantime are
   counted.

4. **Clear stale draft markers.** Department draft markers (`draftSectionMeta`)
   written before the rollback may describe sections that core
   administrators changed later.
   - While production department CMS permissions remain inactive, no markers
     exist and nothing is needed.
   - If markers exist, have a core administrator review the affected
     documents. A core save with a fresh `baseRevision` clears the markers
     for the sections it changes.

5. **Re-enable department accounts** only with the separate production
   activation approval.

## What this procedure does not do

- It does not delete revisions, approval requests or evidence, and it never resets a fence epoch.
- It does not modify published content or settings values.
- It does not change any `super_admin` or `admin` account.
- It does not connect to or change the original live WordPress site, which
  stays read-only.
