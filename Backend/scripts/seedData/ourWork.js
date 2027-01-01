// Mirrors ui_kits/vyoma-org/OurWork.jsx's hardcoded arrays, restructured for
// the Phase C admin CMS. All text/link values preserved exactly; only
// `active` (default true) is new.
export const INSTITUTION_SANSKRIT_NAME = 'व्योम-वाग्विज्ञान-विद्यापीठम्';

export const SCHOOLS = [
  {
    name: 'School of Linguistics (SOL)',
    tag: 'SOL',
    sanskritName: 'भाषा-विभागः',
    body: 'Safeguards authentic pronunciation, grammar, and linguistics that anchor all structured Sanskrit learning.',
    active: true,
  },
  {
    name: 'School of Anoupacharika Samskrita Education (SOAE)',
    tag: 'SOAE',
    sanskritName: 'अनौपचारिक-संस्कृतशिक्षण-विभागः',
    body: 'Revives informal community sabhā-style learning and accessible open Samskrita courses for learners worldwide.',
    active: true,
  },
  {
    name: 'School of Shastras (SOS)',
    tag: 'SOS',
    sanskritName: 'शास्त्र-विभागः',
    body: 'Carries forward rigorous study of classical śāstric texts under traditional scholarship.',
    active: true,
  },
  {
    name: 'School of Indian Knowledge Systems (SIKS)',
    tag: 'SIKS',
    sanskritName: 'भारतीय-ज्ञान-विभागः',
    body: 'Translates Indian Knowledge Systems into contemporary research, interdisciplinary study, and real-world application.',
    active: true,
  },
  {
    name: 'School of Foundational Traditions and Values (SOFT)',
    tag: 'SOFT',
    sanskritName: 'बाल-गुरुकुलम्',
    body: 'Builds foundational cultural values and lifelong samskāras for young learners through Bāla Gurukulam.',
    active: true,
  },
  {
    name: 'School of Technology (SOT)',
    tag: 'SOT',
    sanskritName: 'तन्त्रज्ञान-प्रयोग-विभागः',
    body: 'Applies modern software engineering, AI, and digital language labs to scale Sanskrit and IKS tools globally.',
    active: true,
  },
  {
    name: 'School of Inclusive Learning (SOIL)',
    tag: 'SOIL',
    sanskritName: 'समन्वय-शिक्षण-विभागः',
    body: 'Extends Sanskrit education inclusively to rural, tribal, underserved, senior, and special-needs communities.',
    active: true,
  },
];

export const CW_PLATFORMS = [
  { n: 'SFH', t: 'Sanskrit From Home', d: '400+ free Sanskrit courses, from basics to śāstras.', u: 'https://www.sanskritfromhome.org/', ul: 'sanskritfromhome.org', soc: ['facebook', 'x', 'instagram', 'youtube'], active: true },
  { n: 'OTT', t: 'Digital Sanskrit (OTT)', d: 'Sanskrit talks, stories, and series, streamed on demand.', u: 'https://digitalsanskrit.com/', ul: 'digitalsanskrit.com', soc: ['facebook', 'instagram', 'whatsapp'], active: true },
  { n: 'DSG', t: 'Digital Sanskrit Guru', d: 'Sanskrit books, digital products, and publications.', u: 'https://digitalsanskritguru.com/?v=13b5bfe96f3e', ul: 'digitalsanskritguru.com', soc: ['facebook', 'instagram'], active: true },
  { n: 'DSLL', t: 'Sanskrit Language Lab', d: 'Curriculum-mapped Sanskrit e-learning tools for schools, colleges, and institutions.', u: 'https://sanskritlanguagelab.com', ul: 'sanskritlanguagelab.com', active: true },
  { n: 'IKS', t: 'IKS / VIKALPA Centre', d: 'Research and real-world application of Indian Knowledge Systems.', u: 'https://iks.vyoma.org/index.html', ul: 'iks.vyoma.org', active: true },
  { n: 'USA', t: 'Vyoma USA', d: 'Our US arm, supporting donors and learners abroad.', u: 'https://vyomausa.org/', ul: 'vyomausa.org', soc: ['facebook', 'x', 'linkedin'], active: true },
  { n: 'App', t: 'Sandhi App', d: 'A free Sanskrit learning app, 50,000+ downloads.', u: '#', ul: 'Google Play', active: true },
];

export const CW_PROGRAMMES = [
  { n: 'Bāla', t: 'Vyoma Bāla Gurukulam', d: 'An immersive after-school SSS course for children aged 6-12.', active: true },
  { n: 'Sabhā', t: 'Sabhā Revival', d: "Reviving India's traditional informal Sanskrit learning sabhas.", active: true },
  { n: 'HEARTS', t: 'HEARTS', d: 'Education and therapy through Sanskrit for children with special needs.', active: true },
  { n: 'Rural', t: 'Rural, Tribal & Govt.', d: 'Sanskrit and value education for underserved communities, including Language Labs in BR Hills and Tyamagondlu.', active: true },
  { n: 'Senior', t: 'Spirituality for Seniors', d: 'Sanskrit and spirituality programmes for seniors.', active: true },
];

export const SEO = { title: null, description: null, canonical: '/our-work', ogImage: null };
