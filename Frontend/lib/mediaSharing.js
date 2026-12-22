// Explicit image sharing with the Blog Editor (core media screen only).
// The server decides: PATCH /admin/media/:id/sharing is restricted to core
// administrators, accepts only images, and the Blog Editor sees a shared
// image only in a session holding media:shared-images:read.

export const SHARE_DEPARTMENT = 'blog';

export function isSharedWithBlog(item) {
  return Array.isArray(item?.sharedWithDepartments) && item.sharedWithDepartments.includes(SHARE_DEPARTMENT);
}

export function canShareWithBlog(item) {
  return item?.kind === 'image' && typeof item?.mimeType === 'string' && item.mimeType.startsWith('image/');
}

// Request body to share (true) or stop sharing (false). Only this field is sent.
export function sharingRequestBody(share) {
  return { sharedWithDepartments: share ? [SHARE_DEPARTMENT] : [] };
}
