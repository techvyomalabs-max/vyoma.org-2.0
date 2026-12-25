# Department administrator access: rollout and activation

This document covers how department administrator access (`finance_admin`,
`marketing_admin`, `hr_admin`, `blog_editor`) is switched on and off, and how
the frontend should use the effective permissions the backend returns.

For rolling back the release itself, see `DEPARTMENT_ADMIN_ROLLBACK.md`. All
rules in `ROLLBACK.md` §10 and `Backend/STAGING.md` apply here as well.

## Two separate controls

| Control | What it decides | Where it lives | Default |
|---|---|---|---|
| **Rollout switch** `DEPARTMENT_ADMIN_ROLLOUT` | Whether department accounts can use the system at all. | Server environment | **Inactive**: anything other than the exact value `enabled` |
| **Permission grant sets** | What an active department account may do. | `src/modules/auth/departmentPermissionGrants.js` (approved sets) plus stored role records (insert-only provisioning) | Version 1 only: one dashboard permission per role |

The two controls are independent:

- Turning the rollout on never grants a permission beyond the approved grant set.
- Approving a grant set never makes department access active.

Versions 2 and 3 are proposals and are not active anywhere.

## What "inactive" means

While `DEPARTMENT_ADMIN_ROLLOUT` is not `enabled`:

- **Sign-in:** department accounts cannot sign in or complete an MFA sign-in.
  - The check runs only after the password or code has been verified, so a
    caller without the password learns nothing about the account type.
  - The response is `403 DEPARTMENT_ACCESS_INACTIVE`.
  - Each refusal is audited as `auth.department_access_inactive`.
- **Refresh:** department sessions cannot be refreshed.
- **Existing tokens:** every authenticated request from a department
  session is refused, including access tokens issued while the rollout was
  enabled, and tokens carrying unexpected permissions.
- **New tokens:** newly issued tokens for department roles carry no permissions.
- **Core administrators:** Super Admin and Admin are not affected in any way.
- **Data:** no account, role or permission record is changed.

At start-up the server logs the effective state. An unrecognised value
(for example `true` or `yes`) is logged as an error and treated as inactive.

## Activation (per environment, separately approved)

1. **Get approval** for activation in that specific environment (SEC-001). Production needs its own approval.
2. **Make sure the department accounts exist.**
   - They are created by a Super Admin through the existing user management screen.
   - No account is created or changed by this switch.
3. **Set `DEPARTMENT_ADMIN_ROLLOUT=enabled`** in that environment's server
   configuration (never in a committed file), then restart.
4. **Confirm the start-up log** shows `department administrator access: enabled`.
5. **Verify sign-in.** Each department account should sign in with its
   dashboard permission only:
   - `GET /api/v1/auth/me` → `permissions: ["<department>:dashboard"]`;
   - its own dashboard returns 200;
   - other APIs return 403.

Widening what departments can do is a separate step, never part of activation:

- approve a grant set version in `departmentPermissionGrants.js`; then
- run `scripts/activateDepartmentPermissions.js` (a dry run by default, local
  only, refusing unless the stored role matches the previous set exactly).

Each version needs its own approval.

## Deactivation (rollback of access)

1. **Remove the setting** (or set it to anything other than `enabled`) and restart.
2. **Effect:** from the first request after the restart, every department session is
   refused and no department account can sign in. Nothing else changes, and
   nothing needs to be cleaned up.
3. **Optional:** disable individual accounts with the existing account-disabling
   procedure if they must stay blocked even after a later re-activation.

## Frontend contract: effective permissions

`GET /api/v1/auth/me` returns the existing fields (`id`, `name`, `email`,
`roleKey`, `mfaEnabled`) plus two additive fields:

| Field | Meaning |
|---|---|
| `department` | `finance`, `marketing`, `hr`, `blog`, or `null` for core administrators |
| `permissions` | The **effective** permissions the backend enforces for this session, sorted. For department roles this is the capped set (never the raw stored role record). `"*"` means Super Admin. |

**Rules for the frontend:**

- **Use `permissions` only to decide what to show:** menu items, dashboard
  cards and buttons. Example: show the Finance dashboard link only when
  `permissions` includes `finance:dashboard` or `*`.
- **Never use it to protect data.** Every API authorises on the server. A
  hidden button is not a security control, and the frontend must handle
  `403` from any endpoint gracefully.
- **Read it again after sign-in and after every refresh.** Do not cache it
  across sessions. Permissions can change when a role is changed or the
  rollout is switched off.
- **Treat `403 DEPARTMENT_ACCESS_INACTIVE` as "department access is switched
  off".** Show a neutral message and return to the sign-in page. Do not retry.
- **Treat unknown permission strings as absent.** Never derive one permission
  from another (for example, `donations:read` does not imply
  `receipts:download`).
