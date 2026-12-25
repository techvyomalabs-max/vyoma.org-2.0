// Featured blog posts (admin only; the public blog does not use the flag yet).
// PATCH /admin/blog/:id/featured accepts { featured: boolean }; the server
// allows featuring published posts only and requires blog:write.

export function isFeatured(post) {
  return post?.featured === true;
}

export function canToggleFeatured(post) {
  // Any post can be un-featured; only a published post can be featured.
  return isFeatured(post) || post?.status === 'published';
}

export function featuredRequestBody(featured) {
  return { featured: Boolean(featured) };
}

export function featuredButtonLabel(post) {
  return isFeatured(post) ? 'Featured ★ (remove)' : 'Feature';
}
