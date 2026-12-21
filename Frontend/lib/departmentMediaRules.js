// Department media upload rules, for display only: the file picker's
// accept list and the guidance shown next to it. The server decides every
// upload. This mirrors, and must stay identical to:
//   - Backend/src/modules/auth/departmentScopes.js MEDIA_SCOPES
//     (uploadMimeTypes per department role);
//   - Backend/src/modules/media/mediaFilename.js MEDIA_EXTENSIONS_BY_MIME
//     (the extension must match the file type; misleading double
//     extensions such as "invoice.pdf.png" are refused).
// lib/departmentMediaRules.test.mjs imports both backend modules and fails
// if this map drifts from them. Core administrator media screens keep their
// own, unchanged defaults.

const IMAGE_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export const DEPARTMENT_MEDIA_UPLOAD_TYPES = Object.freeze({
  finance: Object.freeze([...IMAGE_TYPES, 'application/pdf']),
  marketing: Object.freeze([...IMAGE_TYPES, 'application/pdf']),
  hr: Object.freeze([...IMAGE_TYPES]),
  blog: Object.freeze([...IMAGE_TYPES]),
});

export const MEDIA_UPLOAD_EXTENSIONS = Object.freeze({
  'image/jpeg': Object.freeze(['.jpg', '.jpeg']),
  'image/png': Object.freeze(['.png']),
  'image/webp': Object.freeze(['.webp']),
  'image/gif': Object.freeze(['.gif']),
  'application/pdf': Object.freeze(['.pdf']),
});

// { mimeTypes, extensions, accept, label, hint } for a department, or null
// for anything that is not a department with upload rules.
export function departmentMediaUploadRules(department) {
  if (typeof department !== 'string' || !Object.prototype.hasOwnProperty.call(DEPARTMENT_MEDIA_UPLOAD_TYPES, department)) return null;
  const mimeTypes = [...DEPARTMENT_MEDIA_UPLOAD_TYPES[department]];
  const extensions = mimeTypes.flatMap((type) => MEDIA_UPLOAD_EXTENSIONS[type]);
  const allowsPdf = mimeTypes.includes('application/pdf');
  return {
    mimeTypes,
    extensions,
    accept: [...mimeTypes, ...extensions].join(','),
    label: allowsPdf ? 'File (JPEG, PNG, WebP or GIF image, or PDF)' : 'Image (JPEG, PNG, WebP or GIF)',
    hint:
      `Allowed file types: ${extensions.join(', ')}.` +
      (allowsPdf ? '' : ' Documents cannot be uploaded by your role.') +
      ' The file name must end in the extension that matches the file type; names with a second, misleading extension (for example "photo.pdf.png") are refused.',
  };
}
