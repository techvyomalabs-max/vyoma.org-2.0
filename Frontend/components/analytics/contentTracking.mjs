// Content engagement events. Never throws.
//
// - gallery_view: a gallery album is opened (album identified by a slug of
//   its public title, never a photo name or caption).
// - resource_click / ebook_access: status 'pending-confirmation'. Wired, but
//   refused by the tracking layer until Marketing approves them and they are
//   listed in ACTIVATED_PENDING_EVENTS (lib/analyticsEvents.js; empty).
// File downloads, video plays, site search and outbound clicks are GA4
// enhanced-measurement events collected by the tag itself and are never sent
// from here.

import { trackEvent } from '../../lib/analyticsTracking.js';

const safe = (fn) => {
  try {
    return fn();
  } catch {
    return { sent: false, reason: 'error' };
  }
};

export function galleryAlbumSlug(album) {
  const source = typeof album?.slug === 'string' && album.slug ? album.slug : album?.title;
  const slug = String(source || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return slug || null;
}

export function trackGalleryView(album, options = {}) {
  return safe(() => {
    const slug = galleryAlbumSlug(album);
    if (!slug) return { sent: false, reason: 'no-album' };
    return trackEvent('gallery_view', { gallery_album: slug }, options);
  });
}

// onClick on the resources table's link cell: only a click on the link.
export function trackResourceClick(event, options = {}) {
  return safe(() => {
    if (!event?.target?.closest?.('a[href]')) return { sent: false, reason: 'not-a-link' };
    return trackEvent('resource_click', { content_group: 'resources' }, options);
  });
}

export function trackEbookAccess(options = {}) {
  return safe(() => trackEvent('ebook_access', { content_group: 'resources' }, options));
}
