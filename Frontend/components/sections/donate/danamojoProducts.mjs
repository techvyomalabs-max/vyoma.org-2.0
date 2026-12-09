// DanaMojo products per donation scheme, copied from the DanaMojo widget on
// each scheme page of the original vyoma.org (read 9 Dec 2026). Each old page
// showed only its own products: e.g. https://vyoma.org/teachers/ (Guru
// Dakshina) used iProductId="7873".
//
// Keys are this site's donation-scheme slugs (plus "corpus", the old
// /corpus/ page). Product IDs are kept as the old pages listed them, in the
// same order (DanaMojo shows them in that order).
//
// To add a new DanaMojo product (e.g. a new course under Vidya Danam): add its
// ID to the scheme's list below and deploy. The ID is in the DanaMojo
// dashboard, or on the old page's widget code.
//
// qrCode: whether the widget shows a UPI QR code -- as each old page had it.

export const DANAMOJO_LAYOUT = 'LIST';

export const DANAMOJO_SCHEMES = Object.freeze({
  'guru-dakshina': {
    title: 'Guru Dakṣiṇā',
    oldPage: '/teachers/',
    qrCode: 'YES',
    products: [7873],
  },
  'vidya-danam': {
    title: 'Vidyā Dānam',
    oldPage: '/education/',
    qrCode: 'YES',
    products: [
      11565, 11544, 11504, 11503, 11483, 11405, 11396, 11384, 11358, 11319, 11283, 11220, 11161, 11154, 11152, 11146,
      11099, 11097, 11092, 11015, 11009, 11006, 10995, 10917, 10921, 10918, 10911, 10832, 10802, 9806, 10706, 10607,
      10545, 10542, 10541, 10451, 10444, 10423, 10397, 10335, 10315, 10298,
    ],
  },
  'grantha-danam': {
    title: 'Grantha Dānam',
    oldPage: '/publication/',
    qrCode: 'YES',
    products: [
      10885, 10884, 10883, 10882, 10017, 10080, 10104, 7904, 9790, 9441, 7870, 7863, 9130, 8257, 8255, 8256, 7914, 7910,
      7872, 7899, 7900, 7906,
    ],
  },
  'vidyarthi-nidhi': {
    title: 'Vidyārthi Nidhi',
    oldPage: '/scholarship-rewards/',
    qrCode: 'NO',
    products: [10063, 10083, 8981, 8979, 7875, 7925, 7879, 7880],
  },
  'sabha-ujjivanam': {
    title: 'Sabhā Ujjīvanam',
    oldPage: '/sabha-fund/',
    qrCode: 'NO',
    products: [7886, 7887, 7888, 7889, 7890],
  },
  'anna-danam': {
    title: 'Anna Dānam',
    oldPage: '/nourishment/',
    qrCode: 'NO',
    products: [7883, 7884, 7885],
  },
  'bala-gurukulam': {
    title: 'Vyoma Bāla Gurukulam',
    oldPage: '/vsp/',
    qrCode: 'NO',
    products: [10962, 10922, 8512, 8511, 7881, 7882, 7832],
  },
  'events-and-projects': {
    title: 'Events & Projects',
    oldPage: '/eventscontribution/',
    qrCode: 'YES',
    products: [10720, 10014, 9907, 9898, 9640, 9346, 9210],
  },
  'general-donation': {
    title: 'General Donation',
    oldPage: '/generaldonation/',
    qrCode: 'YES',
    products: [7832],
  },
  corpus: {
    title: 'Corpus Fund',
    oldPage: '/corpus/',
    qrCode: 'NO',
    products: [9448, 7833],
  },
});

// /donate/online without a scheme (or with an unknown one) shows General
// Donation, like the old site's /generaldonation/ page.
export const DEFAULT_DANAMOJO_SCHEME = 'general-donation';

export function resolveDanamojoScheme(slug) {
  const key = typeof slug === 'string' && Object.hasOwn(DANAMOJO_SCHEMES, slug) ? slug : DEFAULT_DANAMOJO_SCHEME;
  const scheme = DANAMOJO_SCHEMES[key];
  return { slug: key, ...scheme, productIds: scheme.products.join(',') };
}

// Link to the DanaMojo page for a scheme (null/unknown slug -> plain page).
export function danamojoHref(slug) {
  return typeof slug === 'string' && Object.hasOwn(DANAMOJO_SCHEMES, slug)
    ? `/donate/online?scheme=${encodeURIComponent(slug)}`
    : '/donate/online';
}
