import mongoose from 'mongoose';

// RBAC as data, not hardcoded enum branches (Phase 2 Decision D8). The
// provisioned roles are defined in roleDefinitions.js and inserted (never
// overwritten) by roleProvisioning.js.
const roleSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true },
    permissions: { type: [String], default: [] }, // '*' or 'module:action', e.g. 'content:write'
    mfaRequired: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const RoleModel = mongoose.model('Role', roleSchema);
