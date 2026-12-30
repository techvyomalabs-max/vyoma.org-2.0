// Migrated real WordPress media datasets (Resources, What Sanskrit, Where IKS).
// Kept separate from mockData/media.js to stay within file size guidelines.
export const RESOURCE_CATEGORIES = [
  "Repositories of Sanskrit Texts",
  "Video Based Learning",
  "Magazines & Journals",
  "Blogs",
  "Dictionaries",
  "Computational Tools",
  "Tools for Typing, OCR, Fonts",
  "eLearning"
];

export const RESOURCE_ROWS = {
  "Repositories of Sanskrit Texts": [
    {
      "title": "Portal to Sanskrit Resources",
      "desc": "Has more than 100 links from on various headings – updated as of 17th March 2021",
      "link": "https://sanskrit.inria.fr/portal.html"
    },
    {
      "title": "Sanskrit Library",
      "desc": "A vast collection of texts in IAST format, accurately proofread and tagged",
      "link": "https://www.sanskritlibrary.org/textsList.html"
    },
    {
      "title": "eBooks and Texts Internet Archive",
      "desc": "Scanned versions of most printed books available as PDF. Audio books and Manuscript images are also available. Also see: archive.org - texts (https://archive.org/details/texts)",
      "link": "https://archive.org/"
    },
    {
      "title": "Sanskrit Documents",
      "desc": "Wide collection of texts available in multiple scripts. Links to many learning & dictionary resources, processing tools are also available. Also see Link-2 (https://sanskritdocuments.org/sites/) and Link-3 (https://sanskritdocuments.org/TextsElsewhere/)",
      "link": "https://sanskritdocuments.org/"
    },
    {
      "title": "Register of Electronic Texts in Indian Languages",
      "desc": "Machine-readable texts in Indian Languages. Cumulative download and individual download available",
      "link": "http://gretil.sub.uni-goettingen.de/gretil.html"
    },
    {
      "title": "Repository of rawetexts",
      "desc": "Vedas, puranas, grammar and other texts, raw form.",
      "link": "https://github.com/sanskrit/raw_etexts"
    },
    {
      "title": "Dharma Wiki",
      "desc": "Authentic curated dharmic content on Indic knowledge. Collection of articles related to Veda, Vedanta, Dharma, Sastras, Yajnas, temples, etc.",
      "link": "https://dharmawiki.org/index.php/Main_Page"
    },
    {
      "title": "Sanskrit Wikis",
      "desc": "Wikipedia articles, source texts and dictionaries in Sanskrit. Also see: wikisource (https://sa.wikisource.org/wiki/मुख्यपृष्ठम्), wikibooks (https://sa.wikibooks.org/wiki/मुख्यपृष्ठम्), wiktionary (https://sa.wiktionary.org/wiki/मुख्यपृष्ठम्)",
      "link": "https://sa.wikipedia.org/wiki/मुख्यपृष्ठम्"
    },
    {
      "title": "Gita Supersite - IITK",
      "desc": "Initially built for Bhagavadgita, now contains Ramayana, Shankara granthas and upanishads - original texts with multiple commentaries. Also see: valmiki (https://www.valmiki.iitk.ac.in/), sankara (https://www.sankara.iitk.ac.in/), upanishads (https://www.upanishads.iitk.ac.in/)",
      "link": "https://www.gitasupersite.iitk.ac.in/"
    },
    {
      "title": "Vedic Heritage",
      "desc": "One of largest repositories of audio, video and text for Vedas, Vedangas.",
      "link": "http://vedicheritage.gov.in/"
    },
    {
      "title": "Sanskritweb",
      "desc": "Fonts, Vedic texts with svara, dictionaries, Other topics",
      "link": "http://sanskritweb.net/"
    },
    {
      "title": "Sanskrit E-Books",
      "desc": "Large repository of downloadable e-books in Sanskrit",
      "link": "http://www.sanskritebooks.org/"
    },
    {
      "title": "Sanskritworld",
      "desc": "To make the scriptures available in Devanagari Unicode format which is easy to search.",
      "link": "https://www.sanskritworld.in/"
    },
    {
      "title": "SARIT (Search & Retrieval of Indic texts)",
      "desc": "60 documents in XML",
      "link": "https://sarit.indology.info/"
    },
    {
      "title": "Muktabodha Digital Library",
      "desc": "Searchable texts, Paper Transcripts of the IFP,",
      "link": "https://muktabodha.org/digital-library/"
    },
    {
      "title": "Wilbourhall (select Sanskrit) / Sansknet",
      "desc": "Collaborative work of many organisations – large repository of Indic knowledge. Also see: wilbourhall - sansknet (https://www.wilbourhall.org/sansknet/), nsktu (http://nsktu.ac.in/index.php/sansknet-3/)",
      "link": "https://www.wilbourhall.org/"
    },
    {
      "title": "Veda documents",
      "desc": "Multilingual Vedic texts",
      "link": "http://vedavms.in/"
    },
    {
      "title": "Sringeri-Advaita Sharada",
      "desc": "Searchable Prasthanatrayam, prakaranagrantha, and others",
      "link": "https://advaitasharada.sringeri.net/"
    },
    {
      "title": "Yoga Vaisharadi",
      "desc": "Texts with commentaries on Yoga philosophy",
      "link": "https://kymyogavaisharadi.org/"
    },
    {
      "title": "Upanishads",
      "desc": "VMLT, SAFIC initiative – Major & Minor Upanishads",
      "link": "https://upanishads.org.in/"
    },
    {
      "title": "Jain literature",
      "desc": "ancient and contemporary Jain literature",
      "link": "https://jainelibrary.org/"
    },
    {
      "title": "Central Sanskrit University",
      "desc": "Collaborative work of many organisations – large repository of Indic knowledge. Also see: Manuscripts (http://www.sanskrit.nic.in/manuscript.php), ASSP (http://www.sanskrit.nic.in/ASSP/index.html), About Sanskrit (http://www.sanskrit.nic.in/about_sanskrit.php)",
      "link": "http://www.sanskrit.nic.in/ebooks.php"
    },
    {
      "title": "Books - Google",
      "desc": "Can search within the book, kindle or physical purchase",
      "link": "https://books.google.com/"
    },
    {
      "title": "Master wiki of stotras",
      "desc": "Stotras, ashtottaras, sahasranamas, etc. Also see: sanskrit.safire.com (https://sanskrit.safire.com/Sanskrit.html)",
      "link": "http://stotrasamhita.net/wiki/Main_Page"
    },
    {
      "title": "Multi-collection",
      "desc": "collaborative platform on 'Sanskrit & Indology' studies. Also see: Sanskrit-indology-directory (http://sanskrit.samskrutam.com/en.sanskrit-indology-directory.ashx)",
      "link": "http://sanskrit.samskrutam.com/en.MainPage.ashx"
    },
    {
      "title": "Ashtadhyayi",
      "desc": "Comprehensive resource for searchable hyperlinked texts on Vyakarana shastra",
      "link": "https://ashtadhyayi.com/"
    },
    {
      "title": "Maharshi Vedic science",
      "desc": "Pdf files for vidyasthaanas. Also see: Peterffreund (https://www.peterffreund.com/)",
      "link": "https://vedicreserve.miu.edu/"
    },
    {
      "title": "BORI library",
      "desc": "Subscription Model for full access",
      "link": "https://borilib.com/repository/search/searchHome"
    },
    {
      "title": "Sanskrit at the University of Texas at Austin",
      "desc": "Collection of Dharmashastra texts in English transliteration",
      "link": "http://sites.utexas.edu/sanskrit/resources/dharmasastra/"
    },
    {
      "title": "Bhagavadgita search",
      "desc": "Search word",
      "link": "http://bhagavadgita.org.in/search"
    },
    {
      "title": "Vaishnava philosophy",
      "desc": "Few links on Vaishnavism. Also see: Srivaishnava Granthams (https://srivaishnavagranthams.wordpress.com/e-books/), sadagopan.org (https://sadagopan.org/QuickSearch)",
      "link": "http://acharya.org/bk/index.php"
    },
    {
      "title": "Ved Puran",
      "desc": "Audio files in Hindi",
      "link": "http://www.vedpuran.com/#"
    },
    {
      "title": "Vande Mataram Library",
      "desc": "Searchable collection of texts",
      "link": "https://vmlt.in/books"
    },
    {
      "title": "Itihasa Purana - Ramayaynam",
      "desc": "Ramayana with peetika, padaccheda, anvaya. Also see: Raghuvamsha, Gitagovindam, Krishnakarnamritam, etc. (https://www.valmikiramayan.net/giirvaani/default.htm); includes Audio, lectures in Tamil. (https://valmikiramayanam.in/)",
      "link": "https://www.valmikiramayan.net/"
    }
  ],
  "Video Based Learning": [
    {
      "title": "Vyoma Samskrita Patashala – Youtube channel",
      "desc": "",
      "link": "https://www.youtube.com/c/LearnSanskritOnlinevyomasamskrtapathasala"
    },
    {
      "title": "The Sanskrit Channel",
      "desc": "",
      "link": "https://www.youtube.com/c/TheSanskritChannel"
    },
    {
      "title": "Indic Academy",
      "desc": "",
      "link": "https://www.youtube.com/c/IndicAcademy"
    },
    {
      "title": "Advaita Academy",
      "desc": "",
      "link": "https://www.youtube.com/c/AdvaitaAcademy"
    },
    {
      "title": "Indica Yoga",
      "desc": "",
      "link": "https://www.youtube.com/c/IndicaYoga"
    },
    {
      "title": "Chinmaya Vishwavidyapeeth, especially OLA series",
      "desc": "",
      "link": "https://www.youtube.com/c/ChinmayaUniversity"
    },
    {
      "title": "Shaale.com – free and paid lessons in Traditional arts & literature",
      "desc": "",
      "link": "https://www.youtube.com/user/shaaledotcom"
    },
    {
      "title": "Vaidic Gurukulam वैदिक गुरुकुलम्",
      "desc": "",
      "link": "https://www.youtube.com/c/VaidicGurukulam"
    }
  ],
  "Magazines & Journals": [
    {
      "title": "Master link",
      "desc": "",
      "link": "https://sanskritdocuments.org/news/SanskritNewspapersandMagazines.html"
    },
    {
      "title": "From Sanskrit University",
      "desc": "Also see: http://www.sanskrit.nic.in/journals_and_periodicals.php",
      "link": "http://www.sanskrit.nic.in/sanskrit_vimarsah.php"
    },
    {
      "title": "https://rasana.in/",
      "desc": "",
      "link": "https://rasana.in/"
    },
    {
      "title": "https://sudharmasanskritdaily.in/",
      "desc": "",
      "link": "https://sudharmasanskritdaily.in/"
    },
    {
      "title": "http://www.sambhashanasandesha.in/",
      "desc": "",
      "link": "http://www.sambhashanasandesha.in/"
    },
    {
      "title": "https://sites.google.com/site/praachiprajnaa/antarjalapravahah-1/antarjalapatrikah",
      "desc": "",
      "link": "https://sites.google.com/site/praachiprajnaa/antarjalapravahah-1/antarjalapatrikah"
    }
  ],
  "Blogs": [
    {
      "title": "https://sanskritlinks.blogspot.com/",
      "desc": "",
      "link": "https://sanskritlinks.blogspot.com/"
    },
    {
      "title": "https://sathvishayam.wordpress.com/2018/12/10/sanskrit-links-blogspot/",
      "desc": "",
      "link": "https://sathvishayam.wordpress.com/2018/12/10/sanskrit-links-blogspot/"
    }
  ],
  "Dictionaries": [
    {
      "title": "Koshadarshanam – unique course on available dictionaries for Sanskrit and how to use them to get the maximum benefit",
      "desc": "",
      "link": "https://www.sanskritfromhome.in/course/koshadarshanam/"
    },
    {
      "title": "https://kosha.sanskrit.today/",
      "desc": "",
      "link": "https://kosha.sanskrit.today/"
    },
    {
      "title": "https://ashtadhyayi.com/kosha/",
      "desc": "",
      "link": "https://ashtadhyayi.com/kosha/"
    },
    {
      "title": "Cologne Digital Sanskrit Dictionaries (36)",
      "desc": "",
      "link": "https://www.sanskrit-lexicon.uni-koeln.de/"
    },
    {
      "title": "Git Hub – Lexicons, Stardict, colordict, etc. Mobile Usage. Sanskrit koshas (74 koshas bare text)",
      "desc": "",
      "link": "https://github.com/sanskrit-kosha/kosha"
    },
    {
      "title": "Sanskrit koshas (74 koshas in searchable format)",
      "desc": "",
      "link": "https://www.sanskritworld.in/sanskrittool/kosha-search/kosha.html"
    },
    {
      "title": "Mobile Apps – Shabdakalpadruma, Vachaspatyam",
      "desc": "Also see Vachaspatyam: https://play.google.com/store/apps/details?id=com.srujanjha.vachaspatyam&hl=en_IN&gl=US",
      "link": "https://play.google.com/store/apps/details?id=org.shrutijha.sanskrit_sanskrit&hl=en_IN&gl=US&pli=1"
    },
    {
      "title": "Digital Dictionaries of South Asia (i.e. India)",
      "desc": "",
      "link": "https://dsal.uchicago.edu/dictionaries/"
    },
    {
      "title": "Apte",
      "desc": "",
      "link": "https://dsal.uchicago.edu/dictionaries/apte/"
    },
    {
      "title": "संस्कृतकोशसमुच्चयः – Andhra Bharati Team",
      "desc": "",
      "link": "http://www.andhrabharati.com/dictionary/sanskrit/index.php"
    },
    {
      "title": "http://amara.aupasana.com/ (searchable amara)",
      "desc": "",
      "link": "http://amara.aupasana.com/"
    },
    {
      "title": "sandic (earlier: sourceforge)",
      "desc": "Earlier hosted at: http://sourceforge.net/projects/sandic/",
      "link": "https://github.com/novikovag/sandic"
    },
    {
      "title": "Spokensanskrit.org – now learnsanskrit.cc",
      "desc": "Also see: http://learnsanskrit.cc",
      "link": "https://spokensanskrit.org/"
    }
  ],
  "Computational Tools": [
    {
      "title": "Samādhanī",
      "desc": "This website enables one to explore Ancient Sciences and Technologies. Has many tools that provide the basic knowledge of Sanskrit grammar related to word formation, Sandhi, Samāsa and Kāraka. One can access the original Sanskrit texts with some effort.",
      "link": "https://sanskrit.uohyd.ac.in/scl/"
    },
    {
      "title": "Online Sanskrit tools",
      "desc": "This tool provides conversion facility among the romanised transliteration schemes into Devanagari and also from Devanagari into various romanised transliteration schemes. This site also provides tools for analysis of Sanskrit processing: morphological analysis and generation, segmentation, sandhi splitter, and parsing.",
      "link": "http://tdil-dc.in/index.php?option=com_vertical&parentid=84&lang=en"
    },
    {
      "title": "Saṃbhāṣā",
      "desc": "The primary intent of this website is to develop various computational tools for Sanskrit and allied languages like - Mahākośa (a kośa data navigation tool), Āyussaṃkṛtam (Courseware for Āyurvedic Medical students), Tarkasaṅgrahaḥ (Ontological knowledge representation), Vāṅmayī (Create text – explore the meaning), Sāṅgaṇikapāli (Pali language tools), Prācīnanyāyaḥ (Ontological knowledge representation), Sandhi Splitting tool, Bhaṭṭikāvya-nandinī (Explore Bhattikavya with Kāraka dependency diagram), Vaijayantīkośa (Knowledge net), Nāmadhāturūpikā (Denominative verbs), Śabdakautukam (Practice noun forms), Anvayacitraṇam (tool to draw relations)",
      "link": "https://sambhasha.ksu.ac.in/CompLing/"
    },
    {
      "title": "Lexical Database",
      "desc": "This webpage has been designed to provide a lexical database for Sanskrit. It is related to source materials like - Multilingual wordnets and ontologies and their linking, resolving word and attachment ambiguities, identifying correct parts of speech, named entities and non-recursive noun phrases for Marathi and Hindi, Indian language query to English and Hindi Retrieval, automatic translation involving Marathi, Hindi and English, testing if a piece text (hypothesis) is inferable from another (text), detecting polarity-positive/negative/neutral of a given document, especially reviews, studying cognitive aspects of language processing and understanding using eye-tracking. All these are processed with help of CFILT - Computation for Indian Language Technology that primarily focuses on deep semantics and multilinguality that played a pivotal role in these activities by laying stress on semantics has led to research in the above mentioned areas.",
      "link": "https://www.cfilt.iitb.ac.in/wordnet/webswn/wn.php"
    },
    {
      "title": "Sanskrit World",
      "desc": "This website consists of a wide subject-heterogeneity in Sanskrit like: collection of e-books, research papers, online computational tools – accent generator, kosha search, sandhi generator, subanta/tiṅanta generator. Additionally it also has distinct sections like – samāsa, alaṅkāra and M.Phil theses collection from different Universities of Bhārata.",
      "link": "https://www.sanskritworld.in/index/Sanskrittool"
    },
    {
      "title": "Sanskrit Reader",
      "desc": "This network contains links to linguistic and philological databases, computational tools and resources for analysing and annotating Sanskrit texts. It is named after the software \"Sanskrit Reader\", an integrated program for digitizing and tagging Sanskrit texts. This program has been split into the tagging software \"Sanskrit Tagger\" and the OCR engines. In addition, it presents an introduction into the tradition of Bhāratīya alchemy – a witchcraft that developed in medieval forerunner of Bhāratīya Chemistry, concerned with the transmutation of matter, in particular with attempts to convert base metals into gold or find a universal elixir. One such very famous alchemists in the recent times was Cherukumilli Veṅkaṭa Lakṣmī Narasiṃha Rāo (famously known as Pāmula Narasayya) who also had marvellous miraculous powers of removing the toxicity of a snake bite without even viewing/touching the patient.",
      "link": "http://www.sanskritreader.de/"
    },
    {
      "title": "The Sanskrit Heritage Site",
      "desc": "The Sanskrit Heritage Site provides various services for the computational treatment for Sanskrit like – Dictionary Access (with morphology generator), a rich encyclopaedic content about Bhāratīya Culture and other phonological tools like parser and so on.",
      "link": "https://sanskrit.inria.fr/"
    },
    {
      "title": "Digital Corpus of Sanskrit",
      "desc": "This forum is a sandhi-spilt corpus of Sanskrit texts with morphological and lexical analysis. It has been designed for text historical research in Sanskrit linguistics and philology wherein the users can search for words and their collocations in a corpus of more than 48 lakh manually tagged words in 6 lakh plus text lines.",
      "link": "http://www.sanskrit-linguistics.org/dcs/index.php"
    }
  ],
  "Tools for Typing, OCR, Fonts": [
    {
      "title": "SanskritCR (sanskritdictionary.com)",
      "desc": "OCR links",
      "link": "https://ocr.sanskritdictionary.com/#"
    },
    {
      "title": "i2OCR - Convert Sanskrit PDF to text",
      "desc": "OCR links",
      "link": "https://www.i2ocr.com/pdf-ocr-sanskrit"
    },
    {
      "title": "Sanscript | Learn Sanskrit Online",
      "desc": "Script Conversion",
      "link": "https://www.learnsanskrit.org/tools/sanscript/"
    },
    {
      "title": "Aksharamukha",
      "desc": "Script Conversion",
      "link": "https://aksharamukha.appspot.com/converter"
    },
    {
      "title": "Keyswap (for Diacritics / IAST)",
      "desc": "Script Conversion",
      "link": "https://www.yesvedanta.com/keyswap/"
    },
    {
      "title": "Bhasha - Bhasha Tools (google.com)",
      "desc": "Typing Tools",
      "link": "https://sites.google.com/site/bhashaime/"
    },
    {
      "title": "Baraha - Download Baraha (***Official Site***)",
      "desc": "Typing Tools",
      "link": "https://baraha.com/download.php"
    },
    {
      "title": "Pramukh - PramukhIME (free) download Windows version (freedownloadmanager.org)",
      "desc": "Typing Tools",
      "link": "https://en.freedownloadmanager.org/Windows-PC/PramukhIME-FREE.html"
    },
    {
      "title": "Azhagi - Azhagi+ (free) download Windows version (freedownloadmanager.org)",
      "desc": "Typing Tools",
      "link": "https://en.freedownloadmanager.org/Windows-PC/Azhagi-FREE.html"
    },
    {
      "title": "Aksharamala - AKSHARAMALA (free) download Windows version (freedownloadmanager.org)",
      "desc": "Typing Tools",
      "link": "https://en.freedownloadmanager.org/Windows-PC/AKSHARAMALA-FREE.html"
    },
    {
      "title": "Lexilogos - Lexilogos words and wonders of the world",
      "desc": "Typing Tools",
      "link": "https://www.lexilogos.com/keyboard/index.htm"
    },
    {
      "title": "Shobhika - Releases · Sandhi-IITBombay/Shobhika · GitHub",
      "desc": "Unicode Fonts for Devanagari",
      "link": "https://github.com/Sandhi-IITBombay/Shobhika/releases"
    },
    {
      "title": "Siddhanta - Devanagari MPDF siddhanta font download | SourceForge.net",
      "desc": "Unicode Fonts for Devanagari",
      "link": "https://sourceforge.net/projects/devanagarimpdfsiddhantafont/"
    },
    {
      "title": "Adishila - Fonts – आदिशिला (adishila.com)",
      "desc": "Unicode Fonts for Devanagari",
      "link": "https://adishila.com/fonts/"
    },
    {
      "title": "Aparajita - Aparajita Font Free Download (fontreach.com)",
      "desc": "Unicode Fonts for Devanagari",
      "link": "https://www.fontreach.com/aparajita-font-free-download/"
    },
    {
      "title": "Chandas Tools",
      "desc": "Chandas Tools",
      "link": "https://sanskritmetres.appspot.com/"
    }
  ],
  "eLearning": [
    {
      "title": "Central Sanskrit University",
      "desc": "Note: the page’s two links for this item (displayed text \"sanskrit_language_teaching.php\" and \"shastra_shikshan.php\") both point to the same href, http://www.sanskrit.nic.in/shastra_shikshan.php",
      "link": "http://www.sanskrit.nic.in/shastra_shikshan.php"
    },
    {
      "title": "https://www.samskrittutorial.in/",
      "desc": "Also see: https://learnsamskrit.online/",
      "link": "https://www.samskrittutorial.in/"
    },
    {
      "title": "https://learnsanskrit.org/",
      "desc": "",
      "link": "https://learnsanskrit.org/"
    },
    {
      "title": "Online courses in Centre for Indic studies",
      "desc": "",
      "link": "https://cisindus.org/"
    },
    {
      "title": "Online courses - Bhishma School of Indic Studies",
      "desc": "",
      "link": "https://www.bhishmaindics.org/"
    },
    {
      "title": "https://openpathshala.com/",
      "desc": "",
      "link": "https://openpathshala.com/"
    },
    {
      "title": "https://learnsanskritonline.com/",
      "desc": "",
      "link": "https://learnsanskritonline.com/"
    },
    {
      "title": "https://sanskrit.today/",
      "desc": "",
      "link": "https://sanskrit.today/"
    },
    {
      "title": "http://www.acharya.gen.in:8080/sanskrit/lessons.php",
      "desc": "",
      "link": "http://www.acharya.gen.in:8080/sanskrit/lessons.php"
    },
    {
      "title": "http://www.chinmayamission.com/what-we-do/courses/postal-e-vedanta-courses/easy-sanskrit-level-1/",
      "desc": "",
      "link": "http://www.chinmayamission.com/what-we-do/courses/postal-e-vedanta-courses/easy-sanskrit-level-1/"
    },
    {
      "title": "https://www.sanskritmaitri.com/",
      "desc": "",
      "link": "https://www.sanskritmaitri.com/"
    },
    {
      "title": "https://classes.multibhashi.com/courses/live-sanskrit-classes-online",
      "desc": "",
      "link": "https://classes.multibhashi.com/courses/live-sanskrit-classes-online"
    },
    {
      "title": "https://www.apnacourse.com/course/sanskrit-for-beginners",
      "desc": "",
      "link": "https://www.apnacourse.com/course/sanskrit-for-beginners"
    },
    {
      "title": "www.sanskritfromhome.org",
      "desc": "Note: displayed link text says \"www.sanskritfromhome.org\" but the actual href is http://www.sanskritfromhome.in/ (.in, not .org) — preserved as published (href used as link)",
      "link": "http://www.sanskritfromhome.in/"
    },
    {
      "title": "Vidyāsthāna-s - Repositories of Indian Knowledge Systems",
      "desc": "",
      "link": "https://vyoma.org/wp-content/uploads/2024/11/vidyasthanas_the-vedas.pdf"
    },
    {
      "title": "Other Resources - Samskriti Foundation",
      "desc": "",
      "link": "https://samskritifoundation.org/"
    }
  ]
};

export const WHAT_SANSKRIT_CATEGORIES = [
  "Veda",
  "Upaveda",
  "Vedanga",
  "Darshana",
  "Itarashashtra",
  "Kavya",
  "Drushya kavya",
  "Shravya"
];

export const WHAT_SANSKRIT_ROWS = {
  "Veda": [
    {
      "subcategory": "Parts of Veda:",
      "title": "Parts of Vedas - Dr. Sowmya Krishnapur",
      "link": "https://youtu.be/w7vgmJ-fVw4"
    },
    {
      "subcategory": "Rigveda:",
      "title": "Rigveda Suktani - simple Sanskrit explanation for select suktas from Rigveda",
      "link": "https://www.sanskritfromhome.org/course-details/rigveda-suktani-7160"
    }
  ],
  "Upaveda": [
    {
      "subcategory": "Ayurveda:",
      "title": "Basics of Ayurveda (For a Healthy Lifestyle) - Part 1",
      "link": "https://www.sanskritfromhome.org/course-details/ayurveda_basics_part1-36655"
    }
  ],
  "Vedanga": [
    {
      "subcategory": "Shiksha",
      "title": "Introduction to Indian Phonetics through Paniniya Shiksha",
      "link": "https://www.sanskritfromhome.org/course-details/paniniya_shiksha_sanskrit_phonetics-30656"
    },
    {
      "subcategory": "Vyakarna",
      "title": "Learn to Chant Ashtadhyayi",
      "link": "https://www.sanskritfromhome.org/course-details/chant_ashtadhyayi-7261"
    },
    {
      "subcategory": "Vyakarna",
      "title": "Mastery of Paninian Grammar through Kashikavritti",
      "link": "https://www.sanskritfromhome.org/course-details/mastery-of-paninian-grammar-through-kashikavritti-7336"
    },
    {
      "subcategory": "Vyakarna",
      "title": "Laghu Siddhanta Kaumudi",
      "link": "https://www.sanskritfromhome.org/course-details/laghu_siddhanta_kaumudi_part_1-7315"
    },
    {
      "subcategory": "Vyakarna",
      "title": "Dhaatvartha Prakaranam of Vaiyakarana Bhushanasaara",
      "link": "https://www.sanskritfromhome.org/course-details/bhushanasaara-dhaatvartha-7148"
    },
    {
      "subcategory": "Chandas",
      "title": "Chandas - Popular Sanskrit meters explained in simple Sanskrit",
      "link": "https://www.sanskritfromhome.org/course-details/chandas-7242"
    },
    {
      "subcategory": "Jyotisha",
      "title": "A bird's eye view of Siddhanta Jyotisha (Indian Astronomy)",
      "link": "https://www.sanskritfromhome.org/course-details/siddhantajyotisha-37374"
    },
    {
      "subcategory": "Kalpa",
      "title": "Learn to do Ganesha Pooja",
      "link": "https://www.sanskritfromhome.org/course-details/learn-ganesha-pooja-37277"
    }
  ],
  "Darshana": [
    {
      "subcategory": "",
      "title": "Darshanas - Dr. Sowmya Krishnapur",
      "link": "https://youtu.be/UwjsgBRjzhI"
    },
    {
      "subcategory": "Yoga",
      "title": "A study of Yogadarshana of Patanjali",
      "link": "https://www.sanskritfromhome.org/course-details/yogadarshana-patanjali-yoga-sutras-sanskrit-explan-7984"
    },
    {
      "subcategory": "Yoga",
      "title": "Hathayogapradipika - Verse by Verse in simple Sanskrit",
      "link": "https://www.sanskritfromhome.org/course-details/hathayogapradipika-part1-upadeshas1,2-sanskrit-7219"
    },
    {
      "subcategory": "Yoga",
      "title": "Yogasutra Parichaya - Introduction to Yogasutras based on Vyasabhashya",
      "link": "https://www.sanskritfromhome.org/course-details/yogasutra-parichaya-7141"
    },
    {
      "subcategory": "Yoga",
      "title": "Learn to Chant Yogasutras of Patanjali",
      "link": "https://www.sanskritfromhome.org/course-details/yoga-sutras-of-patanjali-2-34591"
    },
    {
      "subcategory": "Nyaya",
      "title": "Learn the Basics of Nyaya Shastra through Tarkabhasha",
      "link": "https://www.sanskritfromhome.org/course-details/learn-the-basics-of-nyaya-shastra-through-tarkabha-7318"
    },
    {
      "subcategory": "Vaisheshika",
      "title": "The Study of Vaisheshika Darshana",
      "link": "https://www.sanskritfromhome.org/course-details/vaisheshika-darshana-7313"
    },
    {
      "subcategory": "Uttara memamsa",
      "title": "Taittiriyopanishad - Part 1 (Shikshavalli)",
      "link": "https://www.sanskritfromhome.org/course-details/taittiriya-1-7162"
    },
    {
      "subcategory": "Uttara memamsa",
      "title": "Introduction to Vedanta",
      "link": "https://www.sanskritfromhome.org/course-details/introduction-to-vedanta-7205"
    },
    {
      "subcategory": "Uttara memamsa",
      "title": "Upanishadaaloka - The Light of the Upanishads",
      "link": "https://www.sanskritfromhome.org/course-details/upanishadaaloka-the-light-of-the-upanishads-7299"
    },
    {
      "subcategory": "Uttara memamsa",
      "title": "Tattvabodha - A Primer to Vedanta",
      "link": "https://www.sanskritfromhome.org/course-details/tattvabodha-a-primer-to-vedanta-35011"
    },
    {
      "subcategory": "Uttara memamsa",
      "title": "Maneesha Panchakam",
      "link": "https://www.sanskritfromhome.org/course-details/maneeshapanchaka-discourse-39042"
    }
  ],
  "Itarashashtra": [
    {
      "subcategory": "Dharma",
      "title": "Sanatana Dharma",
      "link": "https://www.sanskritfromhome.org/course-details/sanatana_dharma_questionandanswers_flipbook-32432"
    },
    {
      "subcategory": "Itihasa",
      "title": "Srimad Valmiki Ramayanam - Navaaha Parayanam",
      "link": "https://www.youtube.com/playlist?list=PLmozlYyYE-ET80ndk3_GtuWgVBxh0WT7a"
    },
    {
      "subcategory": "Itihasa",
      "title": "Adityahridayam - The power of Surya Upasana",
      "link": "https://www.sanskritfromhome.org/course-details/adityahridayam-discourse-7279"
    },
    {
      "subcategory": "Itihasa",
      "title": "Ramayana Ratnamala - Audio",
      "link": "https://www.sanskritfromhome.org/course-details/ramayanaratnamala-7158"
    },
    {
      "subcategory": "Itihasa",
      "title": "Ramayana Ratnamala – Flipbook",
      "link": "https://www.sanskritfromhome.org/course-details/ramayana-ratnamala-flipbook-32820"
    },
    {
      "subcategory": "Itihasa",
      "title": "Learn to Chant Bhagavadgita",
      "link": "https://www.sanskritfromhome.org/course-details/learn-to-chant-gita-7241"
    },
    {
      "subcategory": "Itihasa",
      "title": "Meaning of Vishnu Sahasranama Based on Shaankara Bhaashya",
      "link": "https://www.sanskritfromhome.org/course-details/meaning-of-vishnu-sahasranama-shaankara-bhaashya-7288"
    },
    {
      "subcategory": "Purana",
      "title": "Srimad Bhagavatam Skandha 1 - Simple Verse-by-Verse explanation in Kannada",
      "link": "https://www.sanskritfromhome.org/course-details/srimad-bhagavatam-skandha1-kannada-12203"
    },
    {
      "subcategory": "Purana",
      "title": "Srimad Bhagavatam - Skandha 1(Tamil explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/srimad-bhagavatam-skandha1-tamil-8490"
    },
    {
      "subcategory": "Bhakti",
      "title": "Haribhaktimanjusha",
      "link": "https://www.sanskritfromhome.org/course-details/haribhaktimanjusha-7256"
    },
    {
      "subcategory": "64 Kalaa",
      "title": "The Science of Rangoli rendering and Flower stringing",
      "link": "https://www.sanskritfromhome.org/course-details/TheScienceofRangolirenderingandFlowerstringing-30357"
    },
    {
      "subcategory": "64 Kalaa",
      "title": "Train the Brain with Sanskrit Riddles",
      "link": "https://www.sanskritfromhome.org/course-details/sanskrit-riddles-35007"
    },
    {
      "subcategory": "Ganita",
      "title": "Lilavati - A Primer of Indian Mathematics",
      "link": "https://www.sanskritfromhome.org/course-details/lilavati-7208"
    },
    {
      "subcategory": "Ganita",
      "title": "Entry into Indian Mathematics - Part 1 (Sadratnamala - Chapter 1 & 2)",
      "link": "https://www.sanskritfromhome.org/course-details/indian-mathematics-part1-32533"
    }
  ],
  "Kavya": [
    {
      "subcategory": "",
      "title": "An overview of Sanskrit literary works - Dr. Sowmya Krishnapur",
      "link": "https://youtu.be/uR7SoRiGml0"
    },
    {
      "subcategory": "",
      "title": "An overview of Sanskrit literary works (contd.) - Dr. Sowmya Krishnapur",
      "link": "https://youtu.be/OqYSxzkj6Fs"
    }
  ],
  "Drushya kavya": [
    {
      "subcategory": "Roopaka",
      "title": "Abhijnana Shakuntalam",
      "link": "https://www.sanskritfromhome.org/course-details/abhijnanashakuntalam-tamil-7254"
    },
    {
      "subcategory": "Roopaka",
      "title": "Uttararamacharitam",
      "link": "https://www.sanskritfromhome.org/course-details/uttararamacharitam-tamil-7238"
    },
    {
      "subcategory": "Roopaka",
      "title": "Mudrarakshasam - Full Text (Tamil Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/mudrarakshasam-tamil-7282"
    },
    {
      "subcategory": "Roopaka",
      "title": "Mricchakatikam - Full Text (Tamil Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/mricchakatikam-tamil-7240"
    },
    {
      "subcategory": "Roopaka",
      "title": "Mattavilaasa Prahasanam (Tamil Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/mattavilasa_prahasanam-7296"
    },
    {
      "subcategory": "Roopaka",
      "title": "Madhyama Vyayoga - A humorous One-Act Play of Bhasa (Sanskrit Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/madhyama-vyayoga-7331"
    },
    {
      "subcategory": "Nitikavya",
      "title": "Niti Shatakam of Bhartrihari (Sanskrit explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/niti-shatakam-sanskrit-12211"
    },
    {
      "subcategory": "Nitikavya",
      "title": "Vairagyashatakam - Full Text (Tamil Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/vairagyasatakam-tamil-7329"
    },
    {
      "subcategory": "Stotra",
      "title": "Soundaryalahari – Focussed Learning (English explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/soundaryalahari-english-short-meanings-7334"
    },
    {
      "subcategory": "Stotra",
      "title": "Soundaryalahari – Detailed exposition in Kannada",
      "link": "https://www.sanskritfromhome.org/course-details/soundaryalahari-kannada-7333"
    },
    {
      "subcategory": "Stotra",
      "title": "Shivanandalahari – Detailed exposition in Kannada",
      "link": "https://www.sanskritfromhome.org/course-details/shivanandalahari-detailed-kannada-7337"
    },
    {
      "subcategory": "Stotra",
      "title": "Subrahmanya Bhujanga Stotram – Focussed Learning",
      "link": "https://www.sanskritfromhome.org/course-details/subrahmanya-bhujanga-stotram-meaning-english-7421"
    },
    {
      "subcategory": "Stotra",
      "title": "Sri Vedantadeshika's Padukasahasram - A delightful discourse",
      "link": "https://www.sanskritfromhome.org/course-details/padukashasram-discourse-31959"
    },
    {
      "subcategory": "Stotra",
      "title": "Learn Mahishasura Mardini Stotra - A Popular Tongue Twister (Verse by Verse English Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/mahishasura-mardini-stotram-40010"
    }
  ],
  "Shravya": [
    {
      "subcategory": "Gadyakavya",
      "title": "Gadya Sangraha",
      "link": "https://www.sanskritfromhome.org/course-details/gadya-sangraha-tamil-videos-12207"
    },
    {
      "subcategory": "Gadyakavya",
      "title": "Kadambari - Shukanasopadesha (Tamil Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/shukanasopadesa-tamil-7176"
    },
    {
      "subcategory": "Gadyakavya",
      "title": "Dashakumaracharitam - Poorvapeethikaa",
      "link": "https://www.sanskritfromhome.org/course-details/dashakumaracaritam-purvapithika-tamil-7190"
    },
    {
      "subcategory": "Gadyakavya",
      "title": "Kadambari - Shukanasopadesha (Tamil Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/shukanasopadesa-tamil-7176"
    },
    {
      "subcategory": "Gadyakavya",
      "title": "Raghuveera Gadyam of Sri Vedanta Deshika - Simple Sanskrit Meaning",
      "link": "https://www.sanskritfromhome.org/course-details/raghuveera-gadyam-meaning-sanskrit-29388"
    },
    {
      "subcategory": "Padyakavya",
      "title": "Raghuvamsha of Kalidasa - Summary of sargas and special verses (Kannada)",
      "link": "https://www.sanskritfromhome.org/course-details/raghuvamsha-of-kalidasa-videos-kannada-sotinagaraj-7301"
    },
    {
      "subcategory": "Padyakavya",
      "title": "Raghuvamsha - Sarga 1 (Sanskrit Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/raghuvamsha-sarga1-sanskrit-7220"
    },
    {
      "subcategory": "Padyakavya",
      "title": "Yadavabhyudayam - Sarga 1 (Sanskrit Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/yadavabhyudayam-sarga-1-sanskrit-7325"
    },
    {
      "subcategory": "Padyakavya",
      "title": "Venisamharam - Act 3 (Tamil Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/venisamhara-act3-7174"
    },
    {
      "subcategory": "Padyakavya",
      "title": "Shishupala Vadha of Magha - Sarga 1 (Tamil Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/shishupala-vadha-sarga1-tamil-8491"
    },
    {
      "subcategory": "Padyakavya",
      "title": "Kumarasambhava of Kalidasa – Sarga 1 (English explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/kumara-sambhava-sarga1-english-12204"
    },
    {
      "subcategory": "Padyakavya",
      "title": "A Textual Study of Shivaleelarnavam - Sarga 1 (Masterpiece of Neelakantha Deekshitar)",
      "link": "https://www.sanskritfromhome.org/course-details/textual_study_of_shivaleelarnavam_sarga1-31608"
    },
    {
      "subcategory": "Padyakavya",
      "title": "Poorvamegha (Section 1 of Meghaduta - Tamil)",
      "link": "https://www.sanskritfromhome.org/course-details/purvamegha-tamil-7199"
    },
    {
      "subcategory": "Padyakavya",
      "title": "Uttaramegha (Section 2 of Meghaduta - Tamil)",
      "link": "https://www.sanskritfromhome.org/course-details/uttaramegha-tamil-7200"
    },
    {
      "subcategory": "Champukavya",
      "title": "Champu Ramayana - Baalakaanda - In-depth study",
      "link": "https://www.sanskritfromhome.org/course-details/champuramayana-balakanda-sanskrit-7172"
    },
    {
      "subcategory": "Champukavya",
      "title": "Champuramayanam - Sundarakandam (Sanskrit Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/champuramayana-sundarakanda-sanskrit-7217"
    },
    {
      "subcategory": "Champukavya",
      "title": "Nilakanthavijaya Champu - Ashvasas 1,2 (English Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/nilakanthavijayachampu-tamil-7239"
    },
    {
      "subcategory": "Kathasahitya",
      "title": "Stories from the Panchatantra",
      "link": "https://www.sanskritfromhome.org/course-details/pancatantra-stories-7195"
    },
    {
      "subcategory": "Kathasahitya",
      "title": "Learn Life Skills through Panchatantra - 1 A textual study of Mitrabheda",
      "link": "https://www.sanskritfromhome.org/course-details/panchatantra_mitrabheda-31125"
    },
    {
      "subcategory": "Kosha",
      "title": "Learn to Chant Amarakosha - Kanda 1",
      "link": "https://www.sanskritfromhome.org/course-details/chant_amarakosha_kanda1-7262"
    },
    {
      "subcategory": "Kosha",
      "title": "Koshadarshanam - Learn to get the best out of Sanskrit dictionaries",
      "link": "https://www.sanskritfromhome.org/course-details/koshadarshanam-7221"
    },
    {
      "subcategory": "Shashtra kavya",
      "title": "Kaavya - Shaastra -Sambandha - Appreciating the intersection of Literature and Shaastras",
      "link": "https://www.sanskritfromhome.org/course-details/kaavya-shaastra-sambandha-7144"
    },
    {
      "subcategory": "Vidambanakavya",
      "title": "Kalividambanam (Tamil Explanation)",
      "link": "https://www.sanskritfromhome.org/course-details/kalividambanam-tamil-7330"
    }
  ]
};

// Exact Where-IKS / O-MANTRI directory synchronized with https://vyoma.org/where-iks/
export const WHERE_IKS_SERIES = [
  {
    "key": "A",
    "label": "A - Series: Universal",
    "description": "The A-Series brings together foundational and reference-oriented knowledge systems such as Kośa, Encyclopedic Bhāratīya Literature like Veda, Upaniṣad, Itihāsa, Purāṇa, and core repositories that are universally relevant across disciplines and domains of study.",
    "categories": [
      "A1 - Kośa",
      "A2 - Encyclopedic Bhāratīya Literature",
      "A3 - Mother Repositories",
      "A4 - Magazines, Journals and Articles"
    ]
  },
  {
    "key": "B",
    "label": "B - Series: Domain Specific",
    "description": "The B-Series curates structured knowledge across specialized disciplines—ranging from philosophy, sciences, arts, governance, and health—presenting traditional and contemporary domain-specific resources in an organized manner. In this section, the enlisted 16 categories are in line with the themes published by IKS Division of Ministry of Education. The matters related to these are primarily discussed in the A – series – Bhāratīya Encylopedic Literature section.",
    "categories": [
      "B1 - Vedic Philosophical and Cognitive Sciences",
      "B2 - Historical and Civilizational Sciences",
      "B 3 - Contemporary Social/ Cultural Sciences",
      "B 4 - Mathematical, Physical and Astronomical Sciences",
      "B 5 - Speech and Linguistics",
      "B 6 - Political, Economic and Strategic sciences",
      "B 7 - Medical and Health sciences",
      "B 8 - Culinary, Nutritional and Pharmacological Sciences",
      "B 9 - Agricultural Science, Veterinary and animal husbandry",
      "B 10 - Performing Arts",
      "B 11 - Mechanical & Digital Design & Engineering",
      "B 12 - Civil and Architectural Science",
      "B 13 - Fine Arts and Sculpture",
      "B 14 - Chemical, Metallurgical & Material Sciences",
      "B 15 - Fashion and Interior Design",
      "B 16 - Edutainment Sciences"
    ]
  },
  {
    "key": "C",
    "label": "C - Series: Auxiliary Tools, Learning materials & Techniques",
    "description": "The C-Series focuses on supportive digital tools, computational resources, AI-assisted research aids, and diverse learning channels that enhance access, understanding, dissemination, and application of knowledge.",
    "categories": [
      "C 1 - Digitisation of Tools for Typing, OCR, Fonts",
      "C 2 - Computational Tools",
      "C 3 - AI Tools and Links",
      "C 4 - E Learning",
      "C 5 - Youtube Channel Based Learning",
      "C 6 - Blogs",
      "C 7 - Channels and Social Media",
      "C 8 - Tips and Tricks",
      "C 9 - Miscellaneous"
    ]
  }
];

export const WHERE_IKS_CATEGORIES = [
  "A1 - Kośa",
  "A2 - Encyclopedic Bhāratīya Literature",
  "A3 - Mother Repositories",
  "A4 - Magazines, Journals and Articles",
  "B1 - Vedic Philosophical and Cognitive Sciences",
  "B2 - Historical and Civilizational Sciences",
  "B 3 - Contemporary Social/ Cultural Sciences",
  "B 4 - Mathematical, Physical and Astronomical Sciences",
  "B 5 - Speech and Linguistics",
  "B 6 - Political, Economic and Strategic sciences",
  "B 7 - Medical and Health sciences",
  "B 8 - Culinary, Nutritional and Pharmacological Sciences",
  "B 9 - Agricultural Science, Veterinary and animal husbandry",
  "B 10 - Performing Arts",
  "B 11 - Mechanical & Digital Design & Engineering",
  "B 12 - Civil and Architectural Science",
  "B 13 - Fine Arts and Sculpture",
  "B 14 - Chemical, Metallurgical & Material Sciences",
  "B 15 - Fashion and Interior Design",
  "B 16 - Edutainment Sciences",
  "C 1 - Digitisation of Tools for Typing, OCR, Fonts",
  "C 2 - Computational Tools",
  "C 3 - AI Tools and Links",
  "C 4 - E Learning",
  "C 5 - Youtube Channel Based Learning",
  "C 6 - Blogs",
  "C 7 - Channels and Social Media",
  "C 8 - Tips and Tricks",
  "C 9 - Miscellaneous"
];

export const WHERE_IKS_CATEGORY_META = {
  "A1 - Kośa": {
    "intro": "This category includes classical kośas such as Nirukta, Amarakośa, Vacaspatyam, Śabdakalpadruma, and other dictionaries. These works are essential for understanding terminology, etymology, technical vocabulary, and conceptual precision across IKS disciplines. The websites/ portals may also contain additional resources which may be suitably utilised.",
    "headers": [
      "Topic",
      "Resource Link",
      "Description"
    ]
  },
  "A2 - Encyclopedic Bhāratīya Literature": {
    "intro": "Encyclopedic Bhāratīya Literature includes the 4 Vedas, Upaniṣads, Itihāsa (Rāmāyaṇa and Mahābhārata), 18 Purāṇas, and Upa purāṇas, Darśana and Bhagavad-gītā . The websites/ portals may also contain additional resources which may be suitably utilised.",
    "headers": [
      "Topic",
      "Resource Link",
      "Description"
    ]
  },
  "A3 - Mother Repositories": {
    "intro": "",
    "headers": [
      "Name",
      "Resource Link",
      "Description"
    ]
  },
  "A4 - Magazines, Journals and Articles": {
    "intro": "This category includes academic journals, popular and semi-academic magazines, research articles, newsletters, and online publications. The websites/portals may also contain additional resources which may be suitably utilised.",
    "headers": [
      "Name",
      "Resource Link"
    ]
  },
  "B1 - Vedic Philosophical and Cognitive Sciences": {
    "intro": "At the multidisciplinary interface of -\n[Bhāratīya] Darśanas, Upaniṣads, Prasthāna-trayī, Yoga\n[HSS] Eastern & Western Philosophical Thought, Epistemology, Ontology, Philology\n[STEM] Cognitive Science, Neuroscience, Psychology",
    "headers": [
      "Topic",
      "Resource link",
      "Description"
    ]
  },
  "B2 - Historical and Civilizational Sciences": {
    "intro": "At the multidisciplinary interface of - \n [Bhāratīya] Pūrva Mīmāṃsā, Saṃhitā, Brāhmaṇa, Śrauta Sūtra, Gṛhya Sūtra, Śulba Sūtra, Itihāsa, Purāṇa, Dharmaśāstra, Kāvya \n [HSS] History, Archaeology, Anthropology, Manuscriptology, Epigraphy, Philology, \n Geography \n [STEM] Data Science, Mathematics, Computer Science",
    "headers": [
      "Topic",
      "Resource link",
      "Description"
    ]
  },
  "B 3 - Contemporary Social/ Cultural Sciences": {
    "intro": "At the multidisciplinary interface of \n [Bhāratīya] Pūrva Mīmāṃsā, Saṃhitā, Brāhmaṇa, Śrauta Sūtra, Gṛhya Sūtra, Śulba Sūtra, Itihāsa, Purāṇa, Dharmaśāstra, Kāvya \n [HSS] History, Archaeology, Anthropology, Manuscriptology, Epigraphy, Philology, \n Geography \n [STEM] Data Science, Mathematics, Computer Science",
    "headers": [
      "Topic",
      "Resource link",
      "Description"
    ]
  },
  "B 4 - Mathematical, Physical and Astronomical Sciences": {
    "intro": "At the multidisciplinary interface of - \n [Bhāratīya] Jyotiṣya, Śulba Sūtra \n [HSS] History of Science \n [STEM] Astronomy, Algebra, Number theory, Geometry",
    "headers": [
      "Topic",
      "Resource link",
      "Description"
    ]
  },
  "B 5 - Speech and Linguistics": {
    "intro": "At the multidisciplinary interface of - \n [Bhāratīya] Śikṣā, Vyākaraṇa, Chandas, Nirukta, Mīmāṃsā, Mantraśāstra \n [HSS] Comparative Linguistics, Lexicography \n [STEM] Speech Science, Phonetics, Speech Signal Processing, Speech recognition, Natural \n Language Processing",
    "headers": [
      "Topic",
      "Resource link",
      "Description"
    ]
  },
  "B 6 - Political, Economic and Strategic sciences": {
    "intro": "At the multidisciplinary interface of -\n[Bhāratīya] Dhanurveda, Arthaśāstra, Daṇḍanīti, Rājanīti\n[HSS] Political Science, Modern military history, Strategic Affairs, Economics, Public policy,\nManagement, Behavioural Science, Psychology\n[STEM] Systems Science and Modelling, Econometry",
    "headers": [
      "Topic",
      "Resource link",
      "Description"
    ]
  },
  "B 7 - Medical and Health sciences": {
    "intro": "At the multidisciplinary interface of \n [Bhāratīya] Āyurveda, Yoga, Sāṅkhya \n [HSS] Public Policy, Psychology \n [STEM] Medicine, Physiology, Anatomy, Statistics, Life Sciences, Systems Biology, Medical Devices",
    "headers": [
      "Topic",
      "Resource link",
      "Description"
    ]
  },
  "B 8 - Culinary, Nutritional and Pharmacological Sciences": {
    "intro": "At the multidisciplinary interface of -\n[Bhāratīya] Pākaśāstra, Vṛkṣāyurveda, Dravyavijñāna, Āyurveda Kalā, Siddha, Folk medicine\n[HSS] Home Science, Nutrition,\n[STEM] Pharmacology, Botany, Zoology, Biochemistry, Systems Biology",
    "headers": [
      "Topic",
      "Resource link",
      "Description"
    ]
  },
  "B 9 - Agricultural Science, Veterinary and animal husbandry": {
    "intro": "At the multidisciplinary interface of -\n[Bhāratīya] Kṛṣivijñāna, Vṛkṣāyurveda, best practices in agriculture and animal husbandry\n[HSS] Public Policy\n[STEM] Agriculture, Process Engineering, Botany, Zoology, Veterinary Science,\nMeteorology, Climate Science",
    "headers": [
      "Topic",
      "Resource link",
      "Description"
    ]
  },
  "B 10 - Performing Arts": {
    "intro": "At the multidisciplinary interface of -\n[Bhāratīya] Nāṭyaśāstra, Gandharva-kalā, Alaṅkāraśāstra, Sāhitya/Kāvya, Itihāsa, Purāṇa\n[HSS] Musicology, Animation, Computer graphics, Cinematography, Histrionics, Aesthetics,\n[STEM] Signal processing, Affective Neuroscience, Acoustics and Mechanics of instruments",
    "headers": [
      "Topic",
      "Resource Link",
      "Description"
    ]
  },
  "B 11 - Mechanical & Digital Design & Engineering": {
    "intro": "At the multidisciplinary interface of -\n[Bhāratīya] Yantra-kalā, Rasaśāstra, Dhātuśāstra, Vāstuśāstra, Purāṇa, Itihāsa \n[HSS] History of Science, Animation, Digital design, UI design\n[STEM] Mechanical Engineering and Industrial Design, Chemistry, Metallurgy, Data Science\n& ML, Natural Language Processing, Computer Vision, Embedded systems,",
    "headers": []
  },
  "B 12 - Civil and Architectural Science": {
    "intro": "At the multidisciplinary interface of -\n[Bhāratīya] Vāstuśāstra, Śilpaśāstra, Tantra, Śulba Sūtra\n[HSS] Archaeology\n[STEM] Architecture, Conservation, Structural Engineering, Town Planning",
    "headers": [
      "Topic",
      "Resource link",
      "Description"
    ]
  },
  "B 13 - Fine Arts and Sculpture": {
    "intro": "At the multidisciplinary interface of -\n[Bhāratīya] Śilpaśāstra, Alekhyādi-kalā, traditional styles across the country like Tañjāvūr, Madhubanī\n[HSS] Fine arts, Sculpture, Art history\n[STEM] Dyes, Organic paints, Chemistry, Dating of Art",
    "headers": []
  },
  "B 14 - Chemical, Metallurgical & Material Sciences": {
    "intro": "At the multidisciplinary interface of -\n[Bhāratīya] Rasayana sastra, Dhātuśāstra, Itihāsa, Purāṇa, Kāvya \n[HSS] History, Archaeology\n[STEM] Chemistry, Metallurgy, Material Science",
    "headers": [
      "Topic",
      "Resource link",
      "Description"
    ]
  },
  "B 15 - Fashion and Interior Design": {
    "intro": "At the multidisciplinary interface of -\n[Bhāratīya] Alaṅkāraśāstra, Alaṅkāra-kalā, Nāṭyaśāstra, Yoga, Tantra\n[HSS] Fashion, Interior Design, Aesthetics\n[STEM] Materials, 3d printing, Marketing, Public policy",
    "headers": []
  },
  "B 16 - Edutainment Sciences": {
    "intro": "At the multidisciplinary interface of -\n[Bhāratīya] Krīḍā-kalā, Itihāsa, Purāṇa, Darśana, Yoga, Sāṅkhya\n[HSS] Educational Science\n[STEM] Game design, Toy making, Scalable manufacturing, Psychology",
    "headers": []
  },
  "C 1 - Digitisation of Tools for Typing, OCR, Fonts": {
    "intro": "This category includes tools for Saṃskṛta typing (keyboards, transliteration editors, and input methods), OCR technologies for digitizing printed manuscripts and books, and a wide range of Unicode-compliant fonts supporting devanāgarī and other Indic scripts. The websites/portals may also contain additional resources which may be suitably utilised.",
    "headers": [
      "Name",
      "Resource Link",
      "Description"
    ]
  },
  "C 2 - Computational Tools": {
    "intro": "This category includes tools for morphological analysis, sandhi splitting, parsing, tagging, concordance generation, text alignment, and corpus management, as well as platforms for computational linguistics, AI-based language models, and digital philology. The websites/portals may also contain additional resources which may be suitably utilised.",
    "headers": [
      "Name",
      "Resource Link",
      "Description"
    ]
  },
  "C 3 - AI Tools and Links": {
    "intro": "A Structured Workflow for Research and Paper Writing",
    "headers": [
      "Name",
      "Link",
      "Description"
    ]
  },
  "C 4 - E Learning": {
    "intro": "This category brings together a curated collection of online learning platforms, courses, lecture series, and self-learning resources related to Saṃskṛta and Indian Knowledge Systems beyond formal university programs. It includes video lectures, interactive learning modules, digital classrooms, and community-driven initiatives that support learners at different levels. These e-learning resources enable wider access to traditional knowledge through modern pedagogical tools, facilitating flexible, remote, and lifelong learning in Saṃskṛta and IKS. The websites/portals may also contain additional resources which may be suitably utilised.",
    "headers": [
      "Name",
      "Resource Link",
      "Description"
    ]
  },
  "C 5 - Youtube Channel Based Learning": {
    "intro": "This category focuses on video-centric educational resources that support the learning and dissemination of Saṃskṛta and Indian Knowledge Systems. It includes recorded lectures, course series, workshops, demonstrations, and explanatory videos by scholars and institutions. These resources cover language learning, Śāstric studies, philosophy, sciences, and applied disciplines, enabling visual and auditory engagement and making complex concepts accessible to a wider and diverse audience. The websites/portals may also contain additional resources which may be suitably utilised.",
    "headers": [
      "Name",
      "Resource Link",
      "Description"
    ]
  },
  "C 6 - Blogs": {
    "intro": "This category features blogs and informal online writings that engage with Saṃskṛta and Indian Knowledge Systems in an accessible and contemporary manner. The websites/portals may also contain additional resources which may be suitably utilised.",
    "headers": [
      "Resource Link"
    ]
  },
  "C 7 - Channels and Social Media": {
    "intro": "This category brings together a curated set of social media channels and digital outreach platforms dedicated to the promotion, teaching, and popularization of Saṃskṛta and Indian Knowledge Systems. It includes Facebook pages, YouTube channels, and Instagram handles of various institutions.",
    "headers": []
  },
  "C 8 - Tips and Tricks": {
    "intro": "",
    "headers": []
  },
  "C 9 - Miscellaneous": {
    "intro": "",
    "headers": [
      "Name",
      "Resource Link",
      "Description"
    ]
  }
};

export const WHERE_IKS_ROWS = {
  "A1 - Kośa": [
    {
      "topic": "Aggregators",
      "title": "https://kosha.sanskrit.today/",
      "desc": "Comprehensive Sanskrit dictionary portal integrating 60+ lexicons with a unified search interface.",
      "link": "https://kosha.sanskrit.today/"
    },
    {
      "topic": "Aggregators",
      "title": "https://sanskritdictionary.com/",
      "desc": "Aggregated search across multiple Sanskrit dictionaries with a unified search interface.",
      "link": "https://sanskritdictionary.com/"
    },
    {
      "topic": "Aggregators",
      "title": "https://www.sanskrit-lexicon.uni-koeln.de/",
      "desc": "Aggregation of 43 Sanskrit lexicons prepared since 1994 by the Institute of Indology and Tamil Studies, Cologne University.",
      "link": "https://www.sanskrit-lexicon.uni-koeln.de/"
    },
    {
      "topic": "Aggregators",
      "title": "https://sanskritkosha.com/",
      "desc": "Unified search interface for 50+ Sanskrit dictionaries with customizable kośa collections.",
      "link": "https://sanskritkosha.com/"
    },
    {
      "topic": "Aggregators",
      "title": "https://kosha.app/",
      "desc": "Unified search interface for 50+ Sanskrit dictionaries with customizable kośa collections.",
      "link": "https://kosha.app/"
    },
    {
      "topic": "Aggregators",
      "title": "https://www.sanskritebooks.org/category/sanskrit/dictionary-sanskrit/",
      "desc": "Download E-books of various dictionaries and kośa-s.",
      "link": "https://www.sanskritebooks.org/category/sanskrit/dictionary-sanskrit/"
    },
    {
      "topic": "Aggregators",
      "title": "https://sanskritdocuments.org/dict/",
      "desc": "Collection of links to Online Sanskrit Dictionaries and utilities.",
      "link": "https://sanskritdocuments.org/dict/"
    },
    {
      "topic": "Aggregators",
      "title": "https://mahakosha.sambhasha.ksu.ac.in/",
      "desc": "Knowledge network integrating multiple Sanskrit kośas with semantic, ontological, and lexical information.",
      "link": "https://mahakosha.sambhasha.ksu.ac.in/"
    },
    {
      "topic": "Aggregators",
      "title": "https://www.sanskritfromhome.in/course/koshadarshanam/",
      "desc": "Free Online course on understanding and effectively using major Sanskrit dictionaries.",
      "link": "https://www.sanskritfromhome.in/course/koshadarshanam/"
    },
    {
      "topic": "Aggregators",
      "title": "http://sanskritweb.net/sansdocs/reverse1.pdf",
      "desc": "Reverse Sanskrit dictionary indexing words by their endings rather than their beginnings.",
      "link": "http://sanskritweb.net/sansdocs/reverse1.pdf"
    },
    {
      "topic": "Aggregators",
      "title": "https://github.com/sanskrit/raw_etexts/tree/master/koshaH",
      "desc": "GitHub repository of Open-source raw digital texts of Sanskrit kośas for research and reuse.",
      "link": "https://github.com/sanskrit/raw_etexts/tree/master/koshaH"
    },
    {
      "topic": "Aggregators",
      "title": "https://dsal.uchicago.edu/dictionaries/",
      "desc": "Digital library providing access to numerous Sanskrit and Indological dictionaries.",
      "link": "https://dsal.uchicago.edu/dictionaries/"
    },
    {
      "topic": "Aggregators",
      "title": "http://www.andhrabharati.com/dictionary/sanskrit/index.php",
      "desc": "Search multiple Sanskrit dictionaries, including Monier-Williams, Wilson, and Cappeller.",
      "link": "http://www.andhrabharati.com/dictionary/sanskrit/index.php"
    },
    {
      "topic": "Specialised Glossaries",
      "title": "https://theveda.org.in/glossary",
      "desc": "Searchable glossary of Vedic Sanskrit words, with concordance and links to Ṛgvedic occurrences.",
      "link": "https://theveda.org.in/glossary"
    },
    {
      "topic": "Specialised Glossaries",
      "title": "https://sanskrit.uohyd.ac.in/scl/kosha_concordance/synset_linking/display.html",
      "desc": "A concordance aligning entries of Amarakośa with the Abhidhānacintāmaṇi tradition and its associated commentaries, showing where each lexical item occurs across these works.",
      "link": "https://sanskrit.uohyd.ac.in/scl/kosha_concordance/synset_linking/display.html"
    },
    {
      "topic": "Specialised Glossaries",
      "title": "https://sacred-texts.com/hin/sktdict.txt",
      "desc": "Plain-text Sanskrit–English glossary with alphabetical word meanings and grammatical notes.",
      "link": "https://sacred-texts.com/hin/sktdict.txt"
    },
    {
      "topic": "Specialised Glossaries",
      "title": "https://www.yesvedanta.com/sanskrit-glossary-1/",
      "desc": "Alphabetical glossary of Vedāntic and philosophical Sanskrit terms with concise English explanations.",
      "link": "https://www.yesvedanta.com/sanskrit-glossary-1/"
    },
    {
      "topic": "Specialised Glossaries",
      "title": "https://incarnateword.in/dict/sans",
      "desc": "Glossary of Sanskrit Terms in Sri Aurobindo's Writings, with explanations and citations.",
      "link": "https://incarnateword.in/dict/sans"
    },
    {
      "topic": "Specialised Glossaries",
      "title": "https://www.swami-krishnananda.org/glossary/glossary_a.html",
      "desc": "Alphabetical glossary of Sanskrit spiritual and philosophical terms with concise English definitions, compiled from Swami Sivananda's writings.",
      "link": "https://www.swami-krishnananda.org/glossary/glossary_a.html"
    },
    {
      "topic": "Nirukta",
      "title": "https://vedicheritage.gov.in/vedangas/nirukta/",
      "desc": "Digital flipbook edition of Yāska's Nirukta with the commentary of Devaraja Yajvan on the Vedic Heritage Portal.",
      "link": "https://vedicheritage.gov.in/vedangas/nirukta/"
    },
    {
      "topic": "Nirukta",
      "title": "https://vedicreserve.miu.edu/nirukt.htm",
      "desc": "Downloadable PDF edition of Yāska's Nirukta from the Vedic Reserve.",
      "link": "https://vedicreserve.miu.edu/nirukt.htm"
    },
    {
      "topic": "Nirukta",
      "title": "https://archive.org/details/nighantuniruktao00yaskuoft/mode/2up",
      "desc": "MLBD edition of Nighantu with Nirukta, Ed. Lakshman Sarup.",
      "link": "https://archive.org/details/nighantuniruktao00yaskuoft/mode/2up"
    },
    {
      "topic": "Amarakośa",
      "title": "https://amarakosha.vyomalabs.in/",
      "desc": "Digital text of the Amarakośa with varga-wise navigation.",
      "link": "https://amarakosha.vyomalabs.in/"
    },
    {
      "topic": "Amarakośa",
      "title": "https://sanskritdocuments.org/sanskrit/amarakosha/",
      "desc": "Digital text of the Amarakośa in multiple scripts.",
      "link": "https://sanskritdocuments.org/sanskrit/amarakosha/"
    },
    {
      "topic": "Amarakośa",
      "title": "http://amara.aupasana.com/",
      "desc": "Searchable Amarakośa with multiple search modes and lexical exploration.",
      "link": "http://amara.aupasana.com/"
    },
    {
      "topic": "Amarakośa",
      "title": "https://ashtadhyayi.com/kosha/",
      "desc": "Interactive, searchable Amarakosha with verse-wise navigation, synonyms, prātipadika and gender information.",
      "link": "https://ashtadhyayi.com/kosha/"
    },
    {
      "topic": "Amarakośa",
      "title": "https://sanskrit.uohyd.ac.in/scl/amarakosha/",
      "desc": "Semantic exploration of the Amarakosha through lexical relationships and ontology.",
      "link": "https://sanskrit.uohyd.ac.in/scl/amarakosha/"
    },
    {
      "topic": "Amarakośa",
      "title": "https://www.sanskritfromhome.org/global-search?Search=Amarakosha",
      "desc": "Free online courses to learn Amarakośa systematically.",
      "link": "https://www.sanskritfromhome.org/global-search?Search=Amarakosha"
    },
    {
      "topic": "Other Kośas",
      "title": "https://learnsanskrit.cc/",
      "desc": "Beginner-friendly Spoken Sanskrit dictionary with conversational phrases and English meanings.",
      "link": "https://learnsanskrit.cc/"
    },
    {
      "topic": "Śabdakalpadruma",
      "title": "https://play.google.com/store/apps/details?id=org.shrutijha.sanskrit_sanskrit&hl=en_IN&gl=US&pli=1",
      "desc": "Offline mobile app for searching the Śabdakalpadruma Sanskrit dictionary.",
      "link": "https://play.google.com/store/apps/details?id=org.shrutijha.sanskrit_sanskrit&hl=en_IN&gl=US&pli=1"
    },
    {
      "topic": "Vācaspatyam",
      "title": "https://www.sanskrit-lexicon.uni-koeln.de/scans/VCPScan/2020/web/index.php",
      "desc": "Searchable digital edition of Tārānātha Tarkavācaspati's Vācaspatyam at Cologne collection.",
      "link": "https://www.sanskrit-lexicon.uni-koeln.de/scans/VCPScan/2020/web/index.php"
    },
    {
      "topic": "Abhidhānaratnamālā of Halāyudha",
      "title": "https://www.sanskrit-lexicon.uni-koeln.de/scans/ARMHScan/2020/web/index.php",
      "desc": "Searchable digital edition of Halāyudha's Abhidhānaratnamālā at Cologne collection.",
      "link": "https://www.sanskrit-lexicon.uni-koeln.de/scans/ARMHScan/2020/web/index.php"
    },
    {
      "topic": "Abhidhānacintāmaṇi of Hemacandrācārya",
      "title": "https://www.sanskrit-lexicon.uni-koeln.de/scans/ABCHScan/2023/web/index.php",
      "desc": "Searchable digital edition of Hemacandra's Abhidhānacintāmaṇi at Cologne collection.",
      "link": "https://www.sanskrit-lexicon.uni-koeln.de/scans/ABCHScan/2023/web/index.php"
    },
    {
      "topic": "Abhidhānacintāmaṇi of Hemacandrācārya",
      "title": "https://dsal.uchicago.edu/dictionaries/macdonell/",
      "desc": "Searchable interface for A practical Sanskrit dictionary by Macdonell.",
      "link": "https://dsal.uchicago.edu/dictionaries/macdonell/"
    },
    {
      "topic": "Abhidhānacintāmaṇi of Hemacandrācārya",
      "title": "https://dsal.uchicago.edu/dictionaries/apte/",
      "desc": "Searchable digital edition of V. S. Apte's Sanskrit-English Dictionary at DSAL collection.",
      "link": "https://dsal.uchicago.edu/dictionaries/apte/"
    }
  ],
  "A2 - Encyclopedic Bhāratīya Literature": [
    {
      "topic": "a. Ṛgveda",
      "title": "https://vedicheritage.gov.in/samhitas/rigveda/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/samhitas/rigveda/"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://vedicheritage.gov.in/brahmanas/#",
      "desc": "",
      "link": "https://vedicheritage.gov.in/brahmanas/#"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://vedicheritage.gov.in/aranyakas/aitareyaranyaka/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/aranyakas/aitareyaranyaka/"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "http://vedavms.in/",
      "desc": "",
      "link": "http://vedavms.in/"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://xn--j2b3a4c.com/rigveda_info",
      "desc": "",
      "link": "https://xn--j2b3a4c.com/rigveda_info"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://texts.wara.in/vedas/rigveda/",
      "desc": "",
      "link": "https://texts.wara.in/vedas/rigveda/"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://sites.google.com/view/rv-pratishakhya",
      "desc": "",
      "link": "https://sites.google.com/view/rv-pratishakhya"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "http://www.detlef108.de/DetlefsSanskritDocuments.htm",
      "desc": "",
      "link": "http://www.detlef108.de/DetlefsSanskritDocuments.htm"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://sanskritdocuments.org/sanskrit/veda/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/veda/"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://sacred-texts.com/hin/rigveda/",
      "desc": "",
      "link": "https://sacred-texts.com/hin/rigveda/"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://sacred-texts.com/hin/rvsan/",
      "desc": "",
      "link": "https://sacred-texts.com/hin/rvsan/"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/veda/rigveda",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/veda/rigveda"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "http://www.detlef108.de/Rigveda.htm",
      "desc": "",
      "link": "http://www.detlef108.de/Rigveda.htm"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://theveda.org.in/rigveda",
      "desc": "",
      "link": "https://theveda.org.in/rigveda"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://vedicscriptures.in/user/login",
      "desc": "",
      "link": "https://vedicscriptures.in/user/login"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://vedicreserve.miu.edu/rk_veda",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/rk_veda"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "http://sanskritweb.net/rigveda/",
      "desc": "",
      "link": "http://sanskritweb.net/rigveda/"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://vmlt.in/rigveda",
      "desc": "",
      "link": "https://vmlt.in/rigveda"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://dharmawiki.org/index.php/Category:Rigveda",
      "desc": "",
      "link": "https://dharmawiki.org/index.php/Category:Rigveda"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://rigveda.sanatana.in/",
      "desc": "",
      "link": "https://rigveda.sanatana.in/"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://iish.org/rig-veda/",
      "desc": "",
      "link": "https://iish.org/rig-veda/"
    },
    {
      "topic": "a. Ṛgveda",
      "title": "https://play.google.com/store/apps/details?id=com.vedic.chant",
      "desc": "This is a Mobile App - an assistant for chanting.",
      "link": "https://play.google.com/store/apps/details?id=com.vedic.chant"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://vedicheritage.gov.in/samhitas/yajurveda/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/samhitas/yajurveda/"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://vedicheritage.gov.in/brahmanas/#",
      "desc": "",
      "link": "https://vedicheritage.gov.in/brahmanas/#"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://vedicheritage.gov.in/aranyakas/brihadaranyaka/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/aranyakas/brihadaranyaka/"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://vedicheritage.gov.in/aranyakas/taittiriya-aranyaka/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/aranyakas/taittiriya-aranyaka/"
    },
    {
      "topic": "b. Yajurveda",
      "title": "http://vedavms.in/",
      "desc": "",
      "link": "http://vedavms.in/"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://xn--j2b3a4c.com/yajurveda_info",
      "desc": "",
      "link": "https://xn--j2b3a4c.com/yajurveda_info"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://texts.wara.in/vedas/yajurveda/",
      "desc": "",
      "link": "https://texts.wara.in/vedas/yajurveda/"
    },
    {
      "topic": "b. Yajurveda",
      "title": "http://www.detlef108.de/DetlefsSanskritDocuments.htm",
      "desc": "",
      "link": "http://www.detlef108.de/DetlefsSanskritDocuments.htm"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://sacred-texts.com/hin/yv/",
      "desc": "",
      "link": "https://sacred-texts.com/hin/yv/"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/veda/yajurveda",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/veda/yajurveda"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://vedicscriptures.in/user/login",
      "desc": "",
      "link": "https://vedicscriptures.in/user/login"
    },
    {
      "topic": "b. Yajurveda",
      "title": "http://sanskritweb.net/yajurveda/",
      "desc": "",
      "link": "http://sanskritweb.net/yajurveda/"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://vedicreserve.miu.edu/yajur_veda",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/yajur_veda"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://vedicreserve.miu.edu/shukl_yajur_veda_pratishakhya.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/shukl_yajur_veda_pratishakhya.htm"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://vedicreserve.miu.edu/krishn_yajur_veda_pratishakhya.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/krishn_yajur_veda_pratishakhya.htm"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://dharmawiki.org/index.php/Formation_of_Yajurveda_Shakas",
      "desc": "",
      "link": "https://dharmawiki.org/index.php/Formation_of_Yajurveda_Shakas_(%E0%A4%AF%E0%A4%9C%E0%A5%81%E0%A4%B0%E0%A5%8D%E0%A4%B5%E0%A5%87%E0%A4%A6%E0%A4%B6%E0%A4%BE%E0%A4%96-%E0%A4%85%E0%A4%B5%E0%A4%A4%E0%A4%B0%E0%A4%A3%E0%A4%AE%E0%A5%8D)"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://sanatana.in/yajurveda_tree",
      "desc": "",
      "link": "https://sanatana.in/yajurveda_tree"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://iish.org/krishna-yajur-veda/",
      "desc": "",
      "link": "https://iish.org/krishna-yajur-veda/"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://iish.org/shukla-yajur-veda/",
      "desc": "",
      "link": "https://iish.org/shukla-yajur-veda/"
    },
    {
      "topic": "b. Yajurveda",
      "title": "https://play.google.com/store/apps/details?id=com.vedic.chant",
      "desc": "This is a Mobile App - an assistant for chanting.",
      "link": "https://play.google.com/store/apps/details?id=com.vedic.chant"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://vedicheritage.gov.in/samhitas/samaveda-samhitas/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/samhitas/samaveda-samhitas/"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://vedicheritage.gov.in/brahmanas/#",
      "desc": "",
      "link": "https://vedicheritage.gov.in/brahmanas/#"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://vedicheritage.gov.in/aranyakas/talavakararanyaka/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/aranyakas/talavakararanyaka/"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "http://vedavms.in/",
      "desc": "",
      "link": "http://vedavms.in/"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://xn--j2b3a4c.com/samveda_info",
      "desc": "",
      "link": "https://xn--j2b3a4c.com/samveda_info"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://texts.wara.in/vedas/samaveda/",
      "desc": "",
      "link": "https://texts.wara.in/vedas/samaveda/"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "http://www.detlef108.de/DetlefsSanskritDocuments.htm",
      "desc": "",
      "link": "http://www.detlef108.de/DetlefsSanskritDocuments.htm"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://sacred-texts.com/hin/sv.htm",
      "desc": "",
      "link": "https://sacred-texts.com/hin/sv.htm"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/veda/samaveda",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/veda/samaveda"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://vedicscriptures.in/user/login",
      "desc": "",
      "link": "https://vedicscriptures.in/user/login"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://vedicreserve.miu.edu/sama_veda",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/sama_veda"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "http://sanskritweb.net/samaveda/",
      "desc": "",
      "link": "http://sanskritweb.net/samaveda/"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://vedicreserve.miu.edu/sama_veda_pratishakhya.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/sama_veda_pratishakhya.htm"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://dharmawiki.org/index.php/Samaveda",
      "desc": "",
      "link": "https://dharmawiki.org/index.php/Samaveda_(%E0%A4%B8%E0%A4%BE%E0%A4%AE%E0%A4%B5%E0%A5%87%E0%A4%A6%E0%A4%83)"
    },
    {
      "topic": "c. Sāmaveda",
      "title": "https://iish.org/sama-veda/",
      "desc": "",
      "link": "https://iish.org/sama-veda/"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "https://vedicheritage.gov.in/samhitas/atharvaveda-samhitas/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/samhitas/atharvaveda-samhitas/"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "https://vedicheritage.gov.in/brahmanas/#",
      "desc": "",
      "link": "https://vedicheritage.gov.in/brahmanas/#"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "http://vedavms.in/",
      "desc": "",
      "link": "http://vedavms.in/"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "https://xn--j2b3a4c.com/atharvaveda_info",
      "desc": "",
      "link": "https://xn--j2b3a4c.com/atharvaveda_info"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "https://texts.wara.in/vedas/atharvaveda/",
      "desc": "",
      "link": "https://texts.wara.in/vedas/atharvaveda/"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "http://www.detlef108.de/DetlefsSanskritDocuments.htm",
      "desc": "",
      "link": "http://www.detlef108.de/DetlefsSanskritDocuments.htm"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "https://sacred-texts.com/hin/av/index.htm",
      "desc": "",
      "link": "https://sacred-texts.com/hin/av/index.htm"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/veda/atharvaveda",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/veda/atharvaveda"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "https://vedicreserve.miu.edu/atharva_veda",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/atharva_veda"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "https://vedicreserve.miu.edu/atharva_veda_pratishakhya.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/atharva_veda_pratishakhya.htm"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "https://dharmawiki.org/index.php/Atharvaveda",
      "desc": "",
      "link": "https://dharmawiki.org/index.php/Atharvaveda_(%E0%A4%85%E0%A4%A5%E0%A4%B0%E0%A5%8D%E0%A4%B5%E0%A4%B5%E0%A5%87%E0%A4%A6%E0%A4%83)"
    },
    {
      "topic": "d. Atharvaveda",
      "title": "https://iish.org/atarva-veda/",
      "desc": "",
      "link": "https://iish.org/atarva-veda/"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://advaitasharada.sringeri.net/",
      "desc": "",
      "link": "https://advaitasharada.sringeri.net/"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://upanishads.org.in/upanishads",
      "desc": "",
      "link": "https://upanishads.org.in/upanishads"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://sanskritdocuments.org/sanskrit/upanishhat/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/upanishhat/"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#upanishads",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#upanishads"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://vedicreserve.miu.edu/upanishad.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/upanishad.htm"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://vedicheritage.gov.in/upanishads/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/upanishads/"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#Upan",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#Upan"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://dharmawiki.org/index.php/Upanishads",
      "desc": "",
      "link": "https://dharmawiki.org/index.php/Upanishads_(%E0%A4%89%E0%A4%AA%E0%A4%A8%E0%A4%BF%E0%A4%B7%E0%A4%A6%E0%A4%83)"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://sacred-texts.com/hin/sbe01/",
      "desc": "",
      "link": "https://sacred-texts.com/hin/sbe01/"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/upanisad",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/upanisad"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://texts.wara.in/#upanishads",
      "desc": "",
      "link": "https://texts.wara.in/#upanishads"
    },
    {
      "topic": "a. Major Upaniṣads",
      "title": "https://advaitabharati.sanatanasampatti.in/Works/",
      "desc": "",
      "link": "https://advaitabharati.sanatanasampatti.in/Works/"
    },
    {
      "topic": "b. Minor Upaniṣads",
      "title": "https://upanishads.org.in/otherupanishads",
      "desc": "",
      "link": "https://upanishads.org.in/otherupanishads"
    },
    {
      "topic": "b. Minor Upaniṣads",
      "title": "https://sacred-texts.com/hin/tmu/",
      "desc": "",
      "link": "https://sacred-texts.com/hin/tmu/"
    },
    {
      "topic": "b. Minor Upaniṣads",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/upanisad",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/upanisad"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://digitalsanskrit.com/E-books/srimadvalmikiramayanam_sundarakandah/",
      "desc": "",
      "link": "https://digitalsanskrit.com/E-books/srimadvalmikiramayanam_sundarakandah/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://www.valmikiramayan.net/",
      "desc": "",
      "link": "https://www.valmikiramayan.net/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://valmiki.gitasupersite.in/",
      "desc": "",
      "link": "https://valmiki.gitasupersite.in/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://heritage.iitk.ac.in/VRAM",
      "desc": "",
      "link": "https://heritage.iitk.ac.in/VRAM"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://www.ramcharitmanas.iitk.ac.in/",
      "desc": "",
      "link": "https://www.ramcharitmanas.iitk.ac.in/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://www.ramakrupadarbar.org/#ramayanam",
      "desc": "",
      "link": "https://www.ramakrupadarbar.org/#ramayanam"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://sanskritdocuments.org/sites/valmikiramayan/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sites/valmikiramayan/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://sanskritdocuments.org/mirrors/ramayana/",
      "desc": "",
      "link": "https://sanskritdocuments.org/mirrors/ramayana/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://sanskritdocuments.org/sanskrit/adhyatmaramayana/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/adhyatmaramayana/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://vedicreserve.miu.edu/itihas.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/itihas.htm"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://www.vedpuran.com/listenmahakavya_Ramacharitamanasa.asp",
      "desc": "",
      "link": "https://www.vedpuran.com/listenmahakavya_Ramacharitamanasa.asp"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://valmikiramayanam.in/",
      "desc": "",
      "link": "https://valmikiramayanam.in/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://ambuda.org/texts/ramayanam/",
      "desc": "",
      "link": "https://ambuda.org/texts/ramayanam/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#Ram",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#Ram"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#epics",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#epics"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://sacred-texts.com/hin/rama/",
      "desc": "",
      "link": "https://sacred-texts.com/hin/rama/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://sanskritsahitya.org/ramayanam/1.1",
      "desc": "",
      "link": "https://sanskritsahitya.org/ramayanam/1.1"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://bombay.indology.info/",
      "desc": "",
      "link": "https://bombay.indology.info/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://nsktu.ac.in/index.php/ramayana-on-internet/",
      "desc": "",
      "link": "https://nsktu.ac.in/index.php/ramayana-on-internet/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/ramayana",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/ramayana"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://ramabhaktisamrajyam.in/",
      "desc": "",
      "link": "https://ramabhaktisamrajyam.in/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://srivalmikiramayana.com/en/",
      "desc": "",
      "link": "https://srivalmikiramayana.com/en/"
    },
    {
      "topic": "a. Rāmāyaṇa",
      "title": "https://itihasa.io/ramayana",
      "desc": "",
      "link": "https://itihasa.io/ramayana"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://sanatana.in/mahabharata/",
      "desc": "",
      "link": "https://sanatana.in/mahabharata/"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://sanskritdocuments.org/mirrors/mahabharata/",
      "desc": "",
      "link": "https://sanskritdocuments.org/mirrors/mahabharata/"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://mahabharata.manipal.edu/#/",
      "desc": "",
      "link": "https://mahabharata.manipal.edu/#/"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://mahabharata.shreevatsa.net/",
      "desc": "",
      "link": "https://mahabharata.shreevatsa.net/"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://heritage.iitk.ac.in/MBH",
      "desc": "",
      "link": "https://heritage.iitk.ac.in/MBH"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://ambuda.org/texts/mahabharatam/",
      "desc": "",
      "link": "https://ambuda.org/texts/mahabharatam/"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#MBh",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#MBh"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://sacred-texts.com/hin/maha/index.htm",
      "desc": "",
      "link": "https://sacred-texts.com/hin/maha/index.htm"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://www.sanskrit-lexicon.uni-koeln.de/scans/MCIScan/2020/web/index.php",
      "desc": "",
      "link": "https://www.sanskrit-lexicon.uni-koeln.de/scans/MCIScan/2020/web/index.php"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://sanskritsahitya.org/mahabharatam",
      "desc": "",
      "link": "https://sanskritsahitya.org/mahabharatam"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://vedicreserve.miu.edu/itihas.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/itihas.htm"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://www.vedpuran.com/listenmahakavya_mahabharat1.asp",
      "desc": "",
      "link": "https://www.vedpuran.com/listenmahakavya_mahabharat1.asp"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://nsktu.ac.in/index.php/mahabharata-on-internet/",
      "desc": "",
      "link": "https://nsktu.ac.in/index.php/mahabharata-on-internet/"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#epics",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#epics"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/mahabharata",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/mahabharata"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://vyas-mahabharat.com/",
      "desc": "",
      "link": "https://vyas-mahabharat.com/"
    },
    {
      "topic": "b. Mahābhārata",
      "title": "https://itihasa.io/mahabharata",
      "desc": "",
      "link": "https://itihasa.io/mahabharata"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://puranasharada.sringeri.net/",
      "desc": "",
      "link": "https://puranasharada.sringeri.net/"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://sanskritdocuments.org/sanskrit/purana/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/purana/"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://vedicreserve.miu.edu/puran.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/puran.htm"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://www.vedpuran.com/listenpuran.asp",
      "desc": "",
      "link": "https://www.vedpuran.com/listenpuran.asp"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://www.wisdomlib.org/purana",
      "desc": "",
      "link": "https://www.wisdomlib.org/purana"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://www.vyasaonline.com/maha-puranas/",
      "desc": "",
      "link": "https://www.vyasaonline.com/maha-puranas/"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://bhaagavatam-firststep.org/",
      "desc": "",
      "link": "https://bhaagavatam-firststep.org/"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://bhagavata.org/",
      "desc": "",
      "link": "https://bhagavata.org/"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#Pur",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#Pur"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://www.sanskrit-lexicon.uni-koeln.de/scans/PUIScan/2020/web/index.php",
      "desc": "",
      "link": "https://www.sanskrit-lexicon.uni-koeln.de/scans/PUIScan/2020/web/index.php"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://www.sanskrit-lexicon.uni-koeln.de/scans/PEScan/2020/web/index.php",
      "desc": "",
      "link": "https://www.sanskrit-lexicon.uni-koeln.de/scans/PEScan/2020/web/index.php"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/purana",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/purana"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://www.sanskritam.world/puranas",
      "desc": "",
      "link": "https://www.sanskritam.world/puranas"
    },
    {
      "topic": "a. Mahā purāṇa",
      "title": "https://www.ramakrupadarbar.org/#bhagavatham",
      "desc": "",
      "link": "https://www.ramakrupadarbar.org/#bhagavatham"
    },
    {
      "topic": "b. Upa purāṇa",
      "title": "https://vedicreserve.miu.edu/puran.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/puran.htm"
    },
    {
      "topic": "Darśana",
      "title": "https://vedicreserve.miu.edu/darshanas/",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/darshanas/"
    },
    {
      "topic": "Darśana",
      "title": "https://dharmawiki.org/index.php/Category:Darshanas",
      "desc": "",
      "link": "https://dharmawiki.org/index.php/Category:Darshanas"
    },
    {
      "topic": "Darśana",
      "title": "https://sanskritdocuments.org/sanskrit/vedanta/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/vedanta/"
    },
    {
      "topic": "Darśana",
      "title": "https://sanskritdocuments.org/sanskrit/shankaracharya/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/shankaracharya/"
    },
    {
      "topic": "Darśana",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#metaphysical",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#metaphysical"
    },
    {
      "topic": "Darśana",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/darsana",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/darsana"
    },
    {
      "topic": "Darśana",
      "title": "https://advaitabharati.sanatanasampatti.in/display/bhashya/BS",
      "desc": "",
      "link": "https://advaitabharati.sanatanasampatti.in/display/bhashya/BS"
    },
    {
      "topic": "Darśana",
      "title": "https://darshanamap.com/",
      "desc": "",
      "link": "https://darshanamap.com/"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://bhagavadgita.org.in/",
      "desc": "",
      "link": "https://bhagavadgita.org.in/"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://www.gitasupersite.iitk.ac.in/",
      "desc": "",
      "link": "https://www.gitasupersite.iitk.ac.in/"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://www.holy-bhagavad-gita.org/",
      "desc": "",
      "link": "https://www.holy-bhagavad-gita.org/"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://vedabase.io/en/",
      "desc": "",
      "link": "https://vedabase.io/en/"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#BhG",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#BhG"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://kymyogavaisharadi.org/display/moola/bhagavadgita/iast",
      "desc": "",
      "link": "https://kymyogavaisharadi.org/display/moola/bhagavadgita/iast"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://sanskritdocuments.org/sanskrit/bhagavadgita/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/bhagavadgita/"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://sacred-texts.com/hin/sbe08/",
      "desc": "",
      "link": "https://sacred-texts.com/hin/sbe08/"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://sacred-texts.com/hin/bgs/",
      "desc": "",
      "link": "https://sacred-texts.com/hin/bgs/"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://sacred-texts.com/hin/sbg/",
      "desc": "",
      "link": "https://sacred-texts.com/hin/sbg/"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://sanskrit.safire.com/pdf/GITA.PDF",
      "desc": "",
      "link": "https://sanskrit.safire.com/pdf/GITA.PDF"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://advaitabharati.sanatanasampatti.in/display/bhashya/Gita",
      "desc": "",
      "link": "https://advaitabharati.sanatanasampatti.in/display/bhashya/Gita"
    },
    {
      "topic": "Bhagavad-gītā",
      "title": "https://heritage.iitk.ac.in/SBG",
      "desc": "",
      "link": "https://heritage.iitk.ac.in/SBG"
    }
  ],
  "A3 - Mother Repositories": [
    {
      "topic": "Wisdom Library",
      "title": "https://www.wisdomlib.org/",
      "desc": "A large digital portal offering extensive resources on Hinduism, Buddhism, Jainism, Saṃskṛta, Ancient History, Philosophy, and related subjects, including books, articles, hymns, essays, and glossary tools — designed for research and study of Indic and world traditions.",
      "link": "https://www.wisdomlib.org/"
    },
    {
      "topic": "Vedic Reserve — Maharishi International University",
      "title": "https://vedicreserve.miu.edu/",
      "desc": "An online collection of Vedic literature in Saṃskṛta, presented as part of the Department of Maharishi Vedic Science at Maharishi International University, aimed at promoting reading and study of classical Vedic texts. The university is a private institution founded by Maharishi Mahesh Yogi in the U.S. with a focus on consciousness-based education.",
      "link": "https://vedicreserve.miu.edu/"
    },
    {
      "topic": "KSRI eBooks",
      "title": "https://ksri.in/ebooks/",
      "desc": "A large collection of ebooks and texts.",
      "link": "https://ksri.in/ebooks/"
    },
    {
      "topic": "Vedanta Spiritual Library",
      "title": "https://www.celextel.org",
      "desc": "An online Vedānta and spiritual library providing access to a wide range of texts such as the Bhagavad-gītā, Upaniṣad, Veda, Rāmāyaṇa, Vedanta literature, and spiritual works; often presented with translations or commentary. The domain is registered as a private website offering spiritual resources.",
      "link": "https://www.celextel.org"
    },
    {
      "topic": "Search & Retrieval of Indic texts",
      "title": "https://sarit.indology.info/",
      "desc": "60 documents in XML.",
      "link": "https://sarit.indology.info/"
    },
    {
      "topic": "Sanskrit eBooks",
      "title": "https://www.sanskritebooks.org/",
      "desc": "A repository of downloadable Saṃskṛta eBooks.",
      "link": "https://www.sanskritebooks.org/"
    },
    {
      "topic": "Ashtadhyayi",
      "title": "https://ashtadhyayi.com/",
      "desc": "A website dedicated to Pāṇini’s Ashtādhyāyī — the foundational text of Saṃskṛta grammar — including Sūtrā and Dhātu (root) lists, useful for Saṃskṛta learners and scholars.",
      "link": "https://ashtadhyayi.com/"
    },
    {
      "topic": "DharmaWiki",
      "title": "https://dharmawiki.org/index.php/Main_Page",
      "desc": "A wiki-style reference platform for Indian philosophies, religions, and dharmic concepts, providing community-editable articles on a wide range of traditional topics.",
      "link": "https://dharmawiki.org/index.php/Main_Page"
    },
    {
      "topic": "Gitasupersite by IIT Kanpur",
      "title": "https://heritage.iitk.ac.in/",
      "desc": "",
      "link": "https://heritage.iitk.ac.in/"
    },
    {
      "topic": "Bharatiya Janata Party (BJP) e-Library",
      "title": "https://library.bjp.org/jspui/simple-search?query=Artha",
      "desc": "A digital library / repository hosted by the BJP (Bharatiya Janata Party) featuring searchable resources, including books and documents (e.g., Artha and other Indic topics) prioritized by query.",
      "link": "https://library.bjp.org/jspui/simple-search?query=Artha"
    },
    {
      "topic": "Master Portal to Sanskrit links and Resources",
      "title": "https://sanskrit.inria.fr/",
      "desc": "Has more than 100 links from on various headings – updated as of 4th August 2022",
      "link": "https://sanskrit.inria.fr/"
    },
    {
      "topic": "Register of Electronic Texts in Indian Languages",
      "title": "https://gretil.sub.uni-goettingen.de/",
      "desc": "Machine-readable texts in Indian Languages.\nCumulative download and individual. download available",
      "link": "https://gretil.sub.uni-goettingen.de/"
    },
    {
      "topic": "Repository of raw_etexts",
      "title": "https://github.com/sanskrit/raw_etexts",
      "desc": "Veda, Purāṇa, grammar and other texts, raw form.\nUsable for further processing, technological dissemination. \nUseful for Qualitative analysis.",
      "link": "https://github.com/sanskrit/raw_etexts"
    },
    {
      "topic": "Documents, Sites, Audio, institutions (veda paatashaala), scholars etc.",
      "title": "https://sanskritdocuments.org/",
      "desc": "Provide multilanguage support.",
      "link": "https://sanskritdocuments.org/"
    },
    {
      "topic": "Documents, Sites, Audio, institutions (veda paatashaala), scholars etc.",
      "title": "https://sanskritdocuments.org/sites/",
      "desc": "Has learning & dictionary resources.",
      "link": "https://sanskritdocuments.org/sites/"
    },
    {
      "topic": "Documents, Sites, Audio, institutions (veda paatashaala), scholars etc.",
      "title": "https://sanskritdocuments.org/TextsElsewhere/",
      "desc": "Has processing tools.",
      "link": "https://sanskritdocuments.org/TextsElsewhere/"
    },
    {
      "topic": "eBooks and Texts Internet Archive",
      "title": "https://archive.org/",
      "desc": "Contains audio files also.",
      "link": "https://archive.org/"
    },
    {
      "topic": "eBooks and Texts Internet Archive",
      "title": "https://archive.org/details/texts",
      "desc": "Contains audio files also.",
      "link": "https://archive.org/details/texts"
    },
    {
      "topic": "Wilbourhall (select Sanskrit) / Sansknet",
      "title": "https://www.wilbourhall.org/",
      "desc": "Collaborative work of many organizations – large repository of Indic knowledge.",
      "link": "https://www.wilbourhall.org/"
    },
    {
      "topic": "Wilbourhall (select Sanskrit) / Sansknet",
      "title": "https://www.wilbourhall.org/sansknet/",
      "desc": "Collaborative work of many organizations – large repository of Indic knowledge.",
      "link": "https://www.wilbourhall.org/sansknet/"
    },
    {
      "topic": "Wilbourhall (select Sanskrit) / Sansknet",
      "title": "http://nsktu.ac.in/index.php/sansknet-3/",
      "desc": "Collaborative work of many organizations – large repository of Indic knowledge.",
      "link": "http://nsktu.ac.in/index.php/sansknet-3/"
    },
    {
      "topic": "Central Sanskrit University",
      "title": "http://www.sanskrit.nic.in/ebooks.php",
      "desc": "Collaborative work of many organisations – large repository of Indic knowledge.",
      "link": "http://www.sanskrit.nic.in/ebooks.php"
    },
    {
      "topic": "Central Sanskrit University",
      "title": "http://www.sanskrit.nic.in/manuscript.php",
      "desc": "Collaborative work of many organisations – large repository of Indic knowledge.",
      "link": "http://www.sanskrit.nic.in/manuscript.php"
    },
    {
      "topic": "Central Sanskrit University",
      "title": "http://www.sanskrit.nic.in/ASSP/",
      "desc": "Collaborative work of many organisations – large repository of Indic knowledge.",
      "link": "http://www.sanskrit.nic.in/ASSP/"
    },
    {
      "topic": "Central Sanskrit University",
      "title": "http://www.sanskrit.nic.in/about_sanskrit.php",
      "desc": "Collaborative work of many organisations – large repository of Indic knowledge.",
      "link": "http://www.sanskrit.nic.in/about_sanskrit.php"
    },
    {
      "topic": "Bhāratīya Jñāna Saritā",
      "title": "https://bharatiya-jnana-sarita.info/",
      "desc": "A treasure trove of India's rich heritage and knowledge traditions.",
      "link": "https://bharatiya-jnana-sarita.info/"
    },
    {
      "topic": "E-bharatisampat",
      "title": "https://www.ebharatisampat.in/",
      "desc": "E-bharatisampat is an online digital library of free content textual sources in Samskrit, jointly operated by Samskrita Bharati and Samskrit Promotion Foundation. This project aims to host all forms of free Samskrit texts and translations.",
      "link": "https://www.ebharatisampat.in/"
    },
    {
      "topic": "Parāṅkuśācār Institute of Vedic Studies",
      "title": "https://parankusan.ddns.net/",
      "desc": "The comprehensive library houses 4,500+ titles including the complete collection of Late Sri. Parāṅkuśācārya's works and manuscripts, with computerized cataloguing in progress.",
      "link": "https://parankusan.ddns.net/"
    },
    {
      "topic": "Bhāratīya Sanātana Dharma",
      "title": "https://shrutismrti.wixsite.com/ashtaadashavidyaa",
      "desc": "",
      "link": "https://shrutismrti.wixsite.com/ashtaadashavidyaa"
    },
    {
      "topic": "pramāṇa",
      "title": "https://indike.org/pramana/?open=in.veda|commentary,in.veda|aid,in.veda|collection",
      "desc": "Indian literature and primary sources: texts, recensions, commentaries, translations, inscriptions, coins and sites, and what other civilisations wrote about India.",
      "link": "https://indike.org/pramana/?open=in.veda|commentary,in.veda|aid,in.veda|collection"
    },
    {
      "topic": "SAMHiTA - South Asian Manuscript Histories and Textual Archives",
      "title": "https://samhita.iicdelhi.in/manuscript",
      "desc": "SAMHiTA is an initiative to create a relational database and digital archive of Indian and broadly South Asian manuscripts housed in libraries, archives and other repositories outside India, through collaboration with institutional partners.",
      "link": "https://samhita.iicdelhi.in/manuscript"
    },
    {
      "topic": "Author Based Repositories",
      "title": "https://profbmahadevan.org/",
      "desc": "Prof. B. Mahadevan.",
      "link": "https://profbmahadevan.org/"
    },
    {
      "topic": "Author Based Repositories",
      "title": "https://www.bhattadri.net/",
      "desc": "Melpathūr Narāyaṇa Bhaṭṭatiri’s full works: \n1. Narāyaṇīyam\n2. Śrīpāda-saptati, Prabandha, Manameyodaya, etc.",
      "link": "https://www.bhattadri.net/"
    },
    {
      "topic": "Author Based Repositories",
      "title": "https://vidwannrs.in/",
      "desc": "Includes the works of Mahāmahopādhyāya Śrī Vidvān Dr. N. Ranganātha Śarma.",
      "link": "https://vidwannrs.in/"
    },
    {
      "topic": "Author Based Repositories",
      "title": "https://sriayyaval.org/",
      "desc": "Śrī Śrīdhara Veṅkaṭeśa Ayyāval.",
      "link": "https://sriayyaval.org/"
    },
    {
      "topic": "Author Based Repositories",
      "title": "https://sites.google.com/view/koradeeyam/home?pli=1&authuser=0",
      "desc": "This website contains articles and videos related to Indian Knowledge Systems such as Veda-s, Vedāṅga-s, Darśana-s, and Upaveda-s (among others), authored by Mahāmahopādhyāya - Śāstrabhāskara, Ācārya Korada Subrahmanyam, who studied in both Oriental (Gurukulam) and Occidental methods.",
      "link": "https://sites.google.com/view/koradeeyam/home?pli=1&authuser=0"
    }
  ],
  "A4 - Magazines, Journals and Articles": [
    {
      "topic": "Master Link",
      "title": "https://sanskritdocuments.org/news/SanskritNewspapersandMagazines.html",
      "desc": "",
      "link": "https://sanskritdocuments.org/news/SanskritNewspapersandMagazines.html"
    },
    {
      "topic": "Master Link",
      "title": "https://iksindia.org/ebook.php",
      "desc": "",
      "link": "https://iksindia.org/ebook.php"
    },
    {
      "topic": "From Sanskrit University",
      "title": "http://www.sanskrit.nic.in/sanskrit_vimarsah.php",
      "desc": "",
      "link": "http://www.sanskrit.nic.in/sanskrit_vimarsah.php"
    },
    {
      "topic": "From Sanskrit University",
      "title": "http://www.sanskrit.nic.in/journals_and_periodicals.php",
      "desc": "",
      "link": "http://www.sanskrit.nic.in/journals_and_periodicals.php"
    },
    {
      "topic": "Other Links",
      "title": "http://magazines.sringeri.net",
      "desc": "",
      "link": "http://magazines.sringeri.net"
    },
    {
      "topic": "Other Links",
      "title": "https://rasana.in/",
      "desc": "",
      "link": "https://rasana.in/"
    },
    {
      "topic": "Other Links",
      "title": "https://sudharmasanskritdaily.in/",
      "desc": "",
      "link": "https://sudharmasanskritdaily.in/"
    },
    {
      "topic": "Other Links",
      "title": "http://www.sambhashanasandesha.in/",
      "desc": "",
      "link": "http://www.sambhashanasandesha.in/"
    },
    {
      "topic": "Other Links",
      "title": "https://sites.google.com/site/praachiprajnaa/antarjalapravahah-1/antarjalapatrikah",
      "desc": "",
      "link": "https://sites.google.com/site/praachiprajnaa/antarjalapravahah-1/antarjalapatrikah"
    },
    {
      "topic": "Other Links",
      "title": "https://aclanthology.org/",
      "desc": "",
      "link": "https://aclanthology.org/"
    },
    {
      "topic": "Other Links",
      "title": "https://shodhganga.inflibnet.ac.in/",
      "desc": "",
      "link": "https://shodhganga.inflibnet.ac.in/"
    },
    {
      "topic": "Other Links",
      "title": "https://www.sanskrit.nic.in/uploads/2022_11_11_EJournals_Open_Source.pdf",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/uploads/2022_11_11_EJournals_Open_Source.pdf"
    },
    {
      "topic": "Other Links",
      "title": "https://ndl.iitkgp.ac.in/",
      "desc": "",
      "link": "https://ndl.iitkgp.ac.in/"
    },
    {
      "topic": "Other Links",
      "title": "https://svyasa.edu.in/research-publications/",
      "desc": "",
      "link": "https://svyasa.edu.in/research-publications/"
    },
    {
      "topic": "Other Links",
      "title": "https://www.iima.ac.in/faculty-research/research-publications",
      "desc": "",
      "link": "https://www.iima.ac.in/faculty-research/research-publications"
    },
    {
      "topic": "Other Links",
      "title": "https://ideas.repec.org/s/iim/iimawp.html",
      "desc": "",
      "link": "https://ideas.repec.org/s/iim/iimawp.html"
    },
    {
      "topic": "Other Links",
      "title": "https://sanskritlinks.blogspot.com/",
      "desc": "",
      "link": "https://sanskritlinks.blogspot.com/"
    },
    {
      "topic": "Other Links",
      "title": "https://sathvishayam.wordpress.com/2018/12/10/sanskrit-links-blogspot/",
      "desc": "",
      "link": "https://sathvishayam.wordpress.com/2018/12/10/sanskrit-links-blogspot/"
    },
    {
      "topic": "Other Links",
      "title": "https://iksindia.org/",
      "desc": "",
      "link": "https://iksindia.org/"
    },
    {
      "topic": "Other Links",
      "title": "https://www.coomaraswamyfoundation.org/other",
      "desc": "",
      "link": "https://www.coomaraswamyfoundation.org/other"
    },
    {
      "topic": "Other Links",
      "title": "https://resanskrit.com/",
      "desc": "",
      "link": "https://resanskrit.com/"
    },
    {
      "topic": "Other Links",
      "title": "https://www.absplko.in/ajasraa/",
      "desc": "",
      "link": "https://www.absplko.in/ajasraa/"
    },
    {
      "topic": "Other Links",
      "title": "https://www.sanskrit.nic.in/sanskrit_varta.php",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/sanskrit_varta.php"
    },
    {
      "topic": "Other Links",
      "title": "https://csu-balahar.edu.in/Journals.html",
      "desc": "",
      "link": "https://csu-balahar.edu.in/Journals.html"
    },
    {
      "topic": "Other Links",
      "title": "http://www.csu-sringeri.edu.in/journals.html",
      "desc": "",
      "link": "http://www.csu-sringeri.edu.in/journals.html"
    },
    {
      "topic": "Other Links",
      "title": "https://sssu.ac.in/index.php/naac?id=220",
      "desc": "",
      "link": "https://sssu.ac.in/index.php/naac?id=220"
    },
    {
      "topic": "Other Links",
      "title": "https://gandivam.in/index.php",
      "desc": "",
      "link": "https://gandivam.in/index.php"
    },
    {
      "topic": "Other Links",
      "title": "https://haryanaakademi.ac.in/Sanskrit_Academy/magazine",
      "desc": "",
      "link": "https://haryanaakademi.ac.in/Sanskrit_Academy/magazine"
    },
    {
      "topic": "Other Links",
      "title": "https://www.anantaajournal.com/archives/",
      "desc": "",
      "link": "https://www.anantaajournal.com/archives/"
    },
    {
      "topic": "Other Links",
      "title": "https://sanskrit.today/विश्वस्य-वृत्तान्तः/",
      "desc": "",
      "link": "https://sanskrit.today/%E0%A4%B5%E0%A4%BF%E0%A4%B6%E0%A5%8D%E0%A4%B5%E0%A4%B8%E0%A5%8D%E0%A4%AF-%E0%A4%B5%E0%A5%83%E0%A4%A4%E0%A5%8D%E0%A4%A4%E0%A4%BE%E0%A4%A8%E0%A5%8D%E0%A4%A4%E0%A4%83/"
    },
    {
      "topic": "Other Links",
      "title": "https://www.slbsrsv.ac.in/academic/lms/e-research-journal",
      "desc": "",
      "link": "https://www.slbsrsv.ac.in/academic/lms/e-research-journal"
    },
    {
      "topic": "Other Links",
      "title": "https://www.bhu.ac.in/site/UnitHomeTemplate/1_3382_6694",
      "desc": "",
      "link": "https://www.bhu.ac.in/site/UnitHomeTemplate/1_3382_6694"
    },
    {
      "topic": "Other Links",
      "title": "https://ssus.ac.in/research_publications/journals/prathyabhijna",
      "desc": "",
      "link": "https://ssus.ac.in/research_publications/journals/prathyabhijna"
    },
    {
      "topic": "Other Links",
      "title": "https://sanskritacademy.delhi.gov.in/hi/e-magazine",
      "desc": "",
      "link": "https://sanskritacademy.delhi.gov.in/hi/e-magazine"
    },
    {
      "topic": "Other Links",
      "title": "https://www.bhu.ac.in/Site/Page/0_93_578_5056_",
      "desc": "",
      "link": "https://www.bhu.ac.in/Site/Page/0_93_578_5056_"
    },
    {
      "topic": "Other Links",
      "title": "https://kksushodhasamhita.org/index.php/sdsa",
      "desc": "",
      "link": "https://kksushodhasamhita.org/index.php/sdsa"
    },
    {
      "topic": "Other Links",
      "title": "https://pracyajournal.com/",
      "desc": "",
      "link": "https://pracyajournal.com/"
    },
    {
      "topic": "Other Links",
      "title": "https://www.bhu.ac.in/site/Page/1_3239_4515_6886_3489_Vedic-Vigyan-Kendra-Research-Journal",
      "desc": "",
      "link": "https://www.bhu.ac.in/site/Page/1_3239_4515_6886_3489_Vedic-Vigyan-Kendra-Research-Journal"
    },
    {
      "topic": "Other Links",
      "title": "https://sites.google.com/site/praachiprajnaa",
      "desc": "",
      "link": "https://sites.google.com/site/praachiprajnaa"
    },
    {
      "topic": "Other Links",
      "title": "https://journals.smsvaranasi.com/index.php/",
      "desc": "",
      "link": "https://journals.smsvaranasi.com/index.php/"
    },
    {
      "topic": "Other Links",
      "title": "https://insaindia.res.in/indian-journal-of-history-of-science/",
      "desc": "",
      "link": "https://insaindia.res.in/indian-journal-of-history-of-science/"
    },
    {
      "topic": "Other Links",
      "title": "https://bharatiya-jnana-sarita.info/library",
      "desc": "",
      "link": "https://bharatiya-jnana-sarita.info/library"
    },
    {
      "topic": "Other Links",
      "title": "https://libgen.li/",
      "desc": "",
      "link": "https://libgen.li/"
    },
    {
      "topic": "Other Links",
      "title": "https://chinfo.org/product-category/books/research-journal/",
      "desc": "",
      "link": "https://chinfo.org/product-category/books/research-journal/"
    },
    {
      "topic": "Other Links",
      "title": "https://chitrapurmath.net/site/activities-girvanaprathistha-patrika",
      "desc": "",
      "link": "https://chitrapurmath.net/site/activities-girvanaprathistha-patrika"
    },
    {
      "topic": "Other Links",
      "title": "https://book.swadharmaa.com/read/69a07fd798f790f039e6e3f3",
      "desc": "",
      "link": "https://book.swadharmaa.com/read/69a07fd798f790f039e6e3f3"
    },
    {
      "topic": "Other Links",
      "title": "https://hariprasadvarma.substack.com/",
      "desc": "",
      "link": "https://hariprasadvarma.substack.com/"
    },
    {
      "topic": "Other Links",
      "title": "https://www.esamskriti.com/default.aspx",
      "desc": "",
      "link": "https://www.esamskriti.com/default.aspx"
    }
  ],
  "B1 - Vedic Philosophical and Cognitive Sciences": [
    {
      "topic": "Yoga",
      "title": "https://kymyogavaisharadi.org/",
      "desc": "The website/portal consists of principal texts like - yogasūtrā, haṭha-yoga-pradīpikā. Then Commentaries on Yoga-sūtras like - pātañjala-yogasūtra-bhāṣya, rājamārtāṇḍa, yogamaṇiprabhā, yogasiddhāntacandrikā, sūtrārthabodhinī, yogasudhākara, yogacandrikā, yogavallī-yogasūtra-vyākhyā. It also includes sub commentaries on Vyāsa's Commentary to Yogasūtras like - tattva-vaiśāradī-ṭīkā, yogavārtika, bhāsvatī. Also includes Sub-Commentary on tattva-vaiśāradī and Commentary on haṭha-yoga-pradīpikā like pātañjala-rahasyam and jyotsnā-vyākhyā respectively.",
      "link": "https://kymyogavaisharadi.org/"
    },
    {
      "topic": "Centre for Yoga Studies",
      "title": "https://yogastudies.org/",
      "desc": "",
      "link": "https://yogastudies.org/"
    },
    {
      "topic": "Centre for Yoga Studies",
      "title": "https://www.wisdomlib.org/yoga",
      "desc": "",
      "link": "https://www.wisdomlib.org/yoga"
    },
    {
      "topic": "Centre for Yoga Studies",
      "title": "https://sanskritdocuments.org/sanskrit/yoga/+C24",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/yoga/+C24"
    },
    {
      "topic": "Centre for Yoga Studies",
      "title": "https://vedicreserve.miu.edu/yoga",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/yoga"
    },
    {
      "topic": "Centre for Yoga Studies",
      "title": "योगसूत्र | Gita Supersite",
      "desc": "",
      "link": "https://www.gitasupersite.iitk.ac.in/srimad?yogasutra"
    },
    {
      "topic": "Centre for Yoga Studies",
      "title": "https://www.vedpuran.com/listenmahakavya_patanjali.asp",
      "desc": "",
      "link": "https://www.vedpuran.com/listenmahakavya_patanjali.asp"
    },
    {
      "topic": "Centre for Yoga Studies",
      "title": "https://sacred-texts.com/hin/yogasutr.htm",
      "desc": "",
      "link": "https://sacred-texts.com/hin/yogasutr.htm"
    },
    {
      "topic": "Centre for Yoga Studies",
      "title": "https://sacred-texts.com/hin/ysp/",
      "desc": "",
      "link": "https://sacred-texts.com/hin/ysp/"
    },
    {
      "topic": "Centre for Yoga Studies",
      "title": "https://sanskritdocuments.org/sanskrit/yoga/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/yoga/"
    },
    {
      "topic": "Centre for Yoga Studies",
      "title": "https://drive.google.com/file/d/1ChAFK0ndBfUNZrmpVRSTQld_D3nhEqE3/view",
      "desc": "",
      "link": "https://drive.google.com/file/d/1ChAFK0ndBfUNZrmpVRSTQld_D3nhEqE3/view"
    },
    {
      "topic": "Centre for Yoga Studies",
      "title": "https://www.veducation.world/library/Vedic-Studies-%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%AF-%E0%A4%B5%E0%A5%87%E0%A4%A6%E0%A4%BE%E0%A4%82%E0%A4%97/yoga",
      "desc": "",
      "link": "https://www.veducation.world/library/Vedic-Studies-%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%AF-%E0%A4%B5%E0%A5%87%E0%A4%A6%E0%A4%BE%E0%A4%82%E0%A4%97/yoga"
    }
  ],
  "B2 - Historical and Civilizational Sciences": [
    {
      "topic": "Mīmāṃsā",
      "title": "https://github.com/sanskrit/raw_etexts/tree/master/mImAMsA",
      "desc": "",
      "link": "https://github.com/sanskrit/raw_etexts/tree/master/mImAMsA"
    },
    {
      "topic": "Mīmāṃsā",
      "title": "https://vedicreserve.miu.edu/karma_mimamsa.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/karma_mimamsa.htm"
    },
    {
      "topic": "Mīmāṃsā",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#Mimamsa",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#Mimamsa"
    },
    {
      "topic": "Mīmāṃsā",
      "title": "https://www.peterffreund.com/sankarsha/sankarsha.html",
      "desc": "",
      "link": "https://www.peterffreund.com/sankarsha/sankarsha.html"
    },
    {
      "topic": "Dharma-śāstra",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/"
    },
    {
      "topic": "Dharma-śāstra",
      "title": "https://sites.utexas.edu/sanskrit/resources/dharmasastra/",
      "desc": "",
      "link": "https://sites.utexas.edu/sanskrit/resources/dharmasastra/"
    },
    {
      "topic": "Dharma-śāstra",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#DhSutra",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#DhSutra"
    },
    {
      "topic": "Dharma-śāstra",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#law_dharamashastra",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#law_dharamashastra"
    },
    {
      "topic": "Kāvya",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/class/",
      "desc": "The main Sanskrit kāvya (poetry/literary) texts available on the TITUS/Sanskrit Library classification page are - Daśakumāracarita, Meghadūta, Ṛtusaṃhāra, etc.",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/class/"
    },
    {
      "topic": "Kāvya",
      "title": "https://www.sanskrit.nic.in/ASSP/",
      "desc": "The Adhunik Sanskrit Sahitya Pustakalaya section of the Central Sanskrit University portal, dedicated to the promotion and dissemination of modern Sanskrit literature. The collection includes categories such as mahākāvya, khaṇḍakāvya, gadya, nāṭaka, and other literary forms.",
      "link": "https://www.sanskrit.nic.in/ASSP/"
    },
    {
      "topic": "Kāvya",
      "title": "https://www.vedpuran.com/listenpuran.asp",
      "desc": "",
      "link": "https://www.vedpuran.com/listenpuran.asp"
    },
    {
      "topic": "Kāvya",
      "title": "https://drive.google.com/file/d/1rYRlX0ealKHvU1zldrv2XBndwBfZ3E74/view",
      "desc": "",
      "link": "https://drive.google.com/file/d/1rYRlX0ealKHvU1zldrv2XBndwBfZ3E74/view"
    },
    {
      "topic": "Kāvya",
      "title": "https://drive.google.com/file/d/1OH9o7HvV74ergle7upEQLeMhdH5MjMh7/view",
      "desc": "",
      "link": "https://drive.google.com/file/d/1OH9o7HvV74ergle7upEQLeMhdH5MjMh7/view"
    },
    {
      "topic": "Kāvya",
      "title": "https://drive.google.com/file/d/1vOxdMBy-B1MN_4eh0DJ2hoFyVFBBR56o/view",
      "desc": "",
      "link": "https://drive.google.com/file/d/1vOxdMBy-B1MN_4eh0DJ2hoFyVFBBR56o/view"
    },
    {
      "topic": "Kāvya",
      "title": "https://drive.google.com/file/d/13j1uu_GLlJK_7P6zT8WcH3lTBQcTiUsl/",
      "desc": "",
      "link": "https://drive.google.com/file/d/13j1uu_GLlJK_7P6zT8WcH3lTBQcTiUsl/"
    },
    {
      "topic": "Kāvya",
      "title": "https://drive.google.com/file/d/1aXeEloW6Am5iW7aWnkAjjeg8EMiIDcdX/",
      "desc": "",
      "link": "https://drive.google.com/file/d/1aXeEloW6Am5iW7aWnkAjjeg8EMiIDcdX/"
    },
    {
      "topic": "Kāvya",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#sanskritpoetry",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#sanskritpoetry"
    },
    {
      "topic": "Kāvya",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#Kavya",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#Kavya"
    },
    {
      "topic": "Kāvya",
      "title": "https://sanskritdocuments.org/sanskrit/kalidasa/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/kalidasa/"
    },
    {
      "topic": "Kāvya",
      "title": "https://sanskritdocuments.org/sanskrit/sahitya/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/sahitya/"
    },
    {
      "topic": "Kāvya",
      "title": "https://www.peterffreund.com/sankarsha/sankarsha.html",
      "desc": "",
      "link": "https://www.peterffreund.com/sankarsha/sankarsha.html"
    }
  ],
  "B 3 - Contemporary Social/ Cultural Sciences": [
    {
      "topic": "Nāṭaka",
      "title": "https://www.sanskrit.nic.in/ASSP/Nataka.htm",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/ASSP/Nataka.htm"
    },
    {
      "topic": "Nāṭaka",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#sanskritdrama",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#sanskritdrama"
    },
    {
      "topic": "Nāṭaka",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#Drama",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#Drama"
    },
    {
      "topic": "Subhāṣita",
      "title": "https://www.sanskrit.nic.in/data/subhashitani.pdf",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/data/subhashitani.pdf"
    },
    {
      "topic": "Subhāṣita",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#Subhasita",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#Subhasita"
    }
  ],
  "B 4 - Mathematical, Physical and Astronomical Sciences": [
    {
      "topic": "Mathematics (Gaṇita, Bīja-gaṇita, Trikoṇamiti etc)",
      "title": "https://www.wisdomlib.org/ganitashastra",
      "desc": "",
      "link": "https://www.wisdomlib.org/ganitashastra"
    },
    {
      "topic": "Mathematics (Gaṇita, Bīja-gaṇita, Trikoṇamiti etc)",
      "title": "https://www.brhat.in/library_books/developmentofcalculusinindia",
      "desc": "",
      "link": "https://www.brhat.in/library_books/developmentofcalculusinindia"
    },
    {
      "topic": "Mathematics (Gaṇita, Bīja-gaṇita, Trikoṇamiti etc)",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/class/aryabhat",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/class/aryabhat"
    },
    {
      "topic": "Mathematics (Gaṇita, Bīja-gaṇita, Trikoṇamiti etc)",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/class/bhasklil",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/class/bhasklil"
    },
    {
      "topic": "Mathematics (Gaṇita, Bīja-gaṇita, Trikoṇamiti etc)",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/class/bhaskbij",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/class/bhaskbij"
    },
    {
      "topic": "Mathematics (Gaṇita, Bīja-gaṇita, Trikoṇamiti etc)",
      "title": "https://vedicheritage.gov.in/mathematics/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/mathematics/"
    },
    {
      "topic": "Mathematics (Gaṇita, Bīja-gaṇita, Trikoṇamiti etc)",
      "title": "https://www.veducation.world/library/Vedic-Studies-%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%AF-%E0%A4%B5%E0%A5%87%E0%A4%A6%E0%A4%BE%E0%A4%82%E0%A4%97/vedic-maths",
      "desc": "",
      "link": "https://www.veducation.world/library/Vedic-Studies-%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%AF-%E0%A4%B5%E0%A5%87%E0%A4%A6%E0%A4%BE%E0%A4%82%E0%A4%97/vedic-maths"
    },
    {
      "topic": "Mathematics (Gaṇita, Bīja-gaṇita, Trikoṇamiti etc)",
      "title": "https://wilbourhall.org/pdfs/aryabhatiyaEnglish.pdf",
      "desc": "",
      "link": "https://wilbourhall.org/pdfs/aryabhatiyaEnglish.pdf"
    },
    {
      "topic": "Mathematics (Gaṇita, Bīja-gaṇita, Trikoṇamiti etc)",
      "title": "https://wilbourhall.org/pdfs/aryabhatiyawithc00arya.pdf",
      "desc": "",
      "link": "https://wilbourhall.org/pdfs/aryabhatiyawithc00arya.pdf"
    },
    {
      "topic": "Mathematics (Gaṇita, Bīja-gaṇita, Trikoṇamiti etc)",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#mathematics",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#mathematics"
    },
    {
      "topic": "Jyotiṣya (Astronomical calculations, Geometry etc)",
      "title": "https://sanskritdocuments.org/sanskrit/jyotisha/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/jyotisha/"
    },
    {
      "topic": "Jyotiṣya (Astronomical calculations, Geometry etc)",
      "title": "https://vedicreserve.miu.edu/jyotish",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/jyotish"
    },
    {
      "topic": "Jyotiṣya (Astronomical calculations, Geometry etc)",
      "title": "https://vedicheritage.gov.in/vedangas/jyotisha/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/vedangas/jyotisha/"
    },
    {
      "topic": "Jyotiṣya (Astronomical calculations, Geometry etc)",
      "title": "ज्योतिषम् – विकिपीडिया",
      "desc": "",
      "link": "https://hi.wikipedia.org/wiki/%E0%A4%9C%E0%A5%8D%E0%A4%AF%E0%A5%8B%E0%A4%A4%E0%A4%BF%E0%A4%B7"
    },
    {
      "topic": "Jyotiṣya (Astronomical calculations, Geometry etc)",
      "title": "https://wilbourhall.org/index.html#panca",
      "desc": "",
      "link": "https://wilbourhall.org/index.html#panca"
    },
    {
      "topic": "Jyotiṣya (Astronomical calculations, Geometry etc)",
      "title": "https://github.com/sanskrit/raw_etexts/tree/master/jyotiSham",
      "desc": "",
      "link": "https://github.com/sanskrit/raw_etexts/tree/master/jyotiSham"
    },
    {
      "topic": "Jyotiṣya (Astronomical calculations, Geometry etc)",
      "title": "https://vedicheritage.gov.in/astronomy/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/astronomy/"
    },
    {
      "topic": "Jyotiṣya (Astronomical calculations, Geometry etc)",
      "title": "https://vedicheritage.gov.in/vedic-heritage-in-present-context/cosmology/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/vedic-heritage-in-present-context/cosmology/"
    },
    {
      "topic": "Jyotiṣya (Astronomical calculations, Geometry etc)",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#astronomy",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#astronomy"
    },
    {
      "topic": "Jyotiṣya (Astronomical calculations, Geometry etc)",
      "title": "https://www.veducation.world/library/Vedic-Studies-%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%AF-%E0%A4%B5%E0%A5%87%E0%A4%A6%E0%A4%BE%E0%A4%82%E0%A4%97/astrology",
      "desc": "",
      "link": "https://www.veducation.world/library/Vedic-Studies-%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%AF-%E0%A4%B5%E0%A5%87%E0%A4%A6%E0%A4%BE%E0%A4%82%E0%A4%97/astrology"
    }
  ],
  "B 5 - Speech and Linguistics": [
    {
      "topic": "Linguistics",
      "title": "https://ashtadhyayi.com/",
      "desc": "",
      "link": "https://ashtadhyayi.com/"
    },
    {
      "topic": "Linguistics",
      "title": "https://sanskritdocuments.org/learning_tools/ashtadhyayi/",
      "desc": "",
      "link": "https://sanskritdocuments.org/learning_tools/ashtadhyayi/"
    },
    {
      "topic": "Linguistics",
      "title": "https://sanskritdocuments.org/amarakosha/",
      "desc": "",
      "link": "https://sanskritdocuments.org/amarakosha/"
    },
    {
      "topic": "Linguistics",
      "title": "व्याकरणम् – विकिपीडिया",
      "desc": "",
      "link": "https://hi.wikipedia.org/wiki/%E0%A4%B5%E0%A5%8D%E0%A4%AF%E0%A4%BE%E0%A4%95%E0%A4%B0%E0%A4%A3"
    },
    {
      "topic": "Linguistics",
      "title": "https://vedicheritage.gov.in/vedangas/vyakarana/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/vedangas/vyakarana/"
    },
    {
      "topic": "Linguistics",
      "title": "https://vedicreserve.miu.edu/shiksha/shiksha_vedicreserve.html",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/shiksha/shiksha_vedicreserve.html"
    },
    {
      "topic": "Linguistics",
      "title": "https://vedicreserve.miu.edu/kalp.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/kalp.htm"
    },
    {
      "topic": "Linguistics",
      "title": "https://vedicreserve.miu.edu/chhand.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/chhand.htm"
    },
    {
      "topic": "Linguistics",
      "title": "https://vedicreserve.miu.edu/nirukt.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/nirukt.htm"
    },
    {
      "topic": "Linguistics",
      "title": "https://dharmawiki.org/index.php/Category:Vyakarana",
      "desc": "",
      "link": "https://dharmawiki.org/index.php/Category:Vyakarana"
    },
    {
      "topic": "Linguistics",
      "title": "https://vedicheritage.gov.in/vedangas/shiksha/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/vedangas/shiksha/"
    },
    {
      "topic": "Linguistics",
      "title": "https://vedicheritage.gov.in/vedangas/kalpa/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/vedangas/kalpa/"
    },
    {
      "topic": "Linguistics",
      "title": "https://vedicheritage.gov.in/vedangas/vyakarana/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/vedangas/vyakarana/"
    },
    {
      "topic": "Linguistics",
      "title": "https://vedicheritage.gov.in/vedangas/nirukta/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/vedangas/nirukta/"
    },
    {
      "topic": "Linguistics",
      "title": "https://vedicheritage.gov.in/vedangas/chanda/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/vedangas/chanda/"
    },
    {
      "topic": "Linguistics",
      "title": "https://www.peterffreund.com/shiksha/",
      "desc": "",
      "link": "https://www.peterffreund.com/shiksha/"
    },
    {
      "topic": "Linguistics",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#vedangasans",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#vedangasans"
    },
    {
      "topic": "Linguistics",
      "title": "https://www.sanskritlibrary.org/catalogsText/niGaRwu.html",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/niGaRwu.html"
    }
  ],
  "B 6 - Political, Economic and Strategic sciences": [
    {
      "topic": "Dhanurveda",
      "title": "https://vedicreserve.miu.edu/dhanur_veda",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/dhanur_veda"
    },
    {
      "topic": "Arthaśāstra",
      "title": "https://sanskritdocuments.org/doc_z_misc_sociology_astrology/artha.html",
      "desc": "",
      "link": "https://sanskritdocuments.org/doc_z_misc_sociology_astrology/artha.html"
    },
    {
      "topic": "Arthaśāstra",
      "title": "https://www.brhat.in/library_books/arthashastra",
      "desc": "",
      "link": "https://www.brhat.in/library_books/arthashastra"
    },
    {
      "topic": "Arthaśāstra",
      "title": "https://www.brhat.in/library_books/guildsinancientindia",
      "desc": "",
      "link": "https://www.brhat.in/library_books/guildsinancientindia"
    },
    {
      "topic": "Arthaśāstra",
      "title": "https://www.wisdomlib.org/arthashastra",
      "desc": "",
      "link": "https://www.wisdomlib.org/arthashastra"
    },
    {
      "topic": "Arthaśāstra",
      "title": "https://sa.wikisource.org/wiki/%E0%A4%85%E0%A4%B0%E0%A5%8D%E0%A4%A5%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0%E0%A4%AE%E0%A5%8D/%E0%A4%85%E0%A4%A7%E0%A4%BF%E0%A4%95%E0%A4%B0%E0%A4%A3%E0%A4%AE%E0%A5%8D_%E0%A5%A7/%E0%A4%85%E0%A4%A7%E0%A5%8D%E0%A4%AF%E0%A4%BE%E0%A4%AF%E0%A4%83_%E0%A5%A7",
      "desc": "",
      "link": "https://sa.wikisource.org/wiki/%E0%A4%85%E0%A4%B0%E0%A5%8D%E0%A4%A5%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0%E0%A4%AE%E0%A5%8D/%E0%A4%85%E0%A4%A7%E0%A4%BF%E0%A4%95%E0%A4%B0%E0%A4%A3%E0%A4%AE%E0%A5%8D_%E0%A5%A7/%E0%A4%85%E0%A4%A7%E0%A5%8D%E0%A4%AF%E0%A4%BE%E0%A4%AF%E0%A4%83_%E0%A5%A7"
    },
    {
      "topic": "Arthaśāstra",
      "title": "https://www.brhat.in/library_books/arthashastra (Shama Sastry)",
      "desc": "",
      "link": "https://www.brhat.in/library_books/arthashastra"
    },
    {
      "topic": "Arthaśāstra",
      "title": "https://archive.org/details/arthasastrarangarajanl.n.penguin",
      "desc": "",
      "link": "https://archive.org/details/arthasastrarangarajanl.n.penguin"
    },
    {
      "topic": "Arthaśāstra",
      "title": "https://archive.org/details/in.ernet.dli.2015.326578/page/1/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.326578/page/1/mode/2up"
    },
    {
      "topic": "Arthaśāstra",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#Artha",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#Artha"
    },
    {
      "topic": "Arthaśāstra",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/niti/chanakya-niti",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/niti/chanakya-niti"
    },
    {
      "topic": "Arthaśāstra",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#political_economy",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#political_economy"
    },
    {
      "topic": "Smṛti",
      "title": "https://sanskritdocuments.org/doc_z_misc_sociology_astrology/manu.html",
      "desc": "",
      "link": "https://sanskritdocuments.org/doc_z_misc_sociology_astrology/manu.html"
    },
    {
      "topic": "Smṛti",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/manu.html",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/manu.html"
    },
    {
      "topic": "Smṛti",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/ys.html",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/ys.html"
    },
    {
      "topic": "Smṛti",
      "title": "https://sites.utexas.edu/sanskrit/resources/dharmasastra/daksasmrti/",
      "desc": "",
      "link": "https://sites.utexas.edu/sanskrit/resources/dharmasastra/daksasmrti/"
    },
    {
      "topic": "Smṛti",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#DhSmrti",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#DhSmrti"
    },
    {
      "topic": "Smṛti",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#DhNib",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#DhNib"
    },
    {
      "topic": "Smṛti",
      "title": "https://vedicreserve.miu.edu/smriti.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/smriti.htm"
    },
    {
      "topic": "Smṛti",
      "title": "https://vedicheritage.gov.in/legal-systems/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/legal-systems/"
    },
    {
      "topic": "Smṛti",
      "title": "https://www.veducation.world/library/Sastra-शास्त्र/smrti",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/smrti"
    },
    {
      "topic": "Dharmaśāstra",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/"
    },
    {
      "topic": "Dharmaśāstra",
      "title": "https://sites.utexas.edu/sanskrit/resources/dharmasastra/",
      "desc": "",
      "link": "https://sites.utexas.edu/sanskrit/resources/dharmasastra/"
    },
    {
      "topic": "Dharmaśāstra",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#DhSutra",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#DhSutra"
    },
    {
      "topic": "Dharmaśāstra",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#law_dharamashastra",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#law_dharamashastra"
    },
    {
      "topic": "Dharmaśāstra",
      "title": "https://searchable-sanskrit-library.org/U-OF-TEXAS-DHARMASASTRA-ROOT/CM-LIBRARY-MAIN.php",
      "desc": "",
      "link": "https://searchable-sanskrit-library.org/U-OF-TEXAS-DHARMASASTRA-ROOT/CM-LIBRARY-MAIN.php"
    },
    {
      "topic": "Tarkaśāstra",
      "title": "https://sanskrit.uohyd.ac.in/Corpus/CIIL/",
      "desc": "",
      "link": "https://sanskrit.uohyd.ac.in/Corpus/CIIL/"
    },
    {
      "topic": "Tarkaśāstra",
      "title": "https://dharmawiki.org/index.php/Tarkashastra_(%E0%A4%A4%E0%A4%B0%E0%A5%8D%E0%A4%95%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0%E0%A4%AE%E0%A5%8D)",
      "desc": "",
      "link": "https://dharmawiki.org/index.php/Tarkashastra_(%E0%A4%A4%E0%A4%B0%E0%A5%8D%E0%A4%95%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0%E0%A4%AE%E0%A5%8D)"
    },
    {
      "topic": "Tarkaśāstra",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#Nyaya",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#Nyaya"
    },
    {
      "topic": "Tarkaśāstra",
      "title": "https://vedicreserve.miu.edu/darshanas/nyaya.htm",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/darshanas/nyaya.htm"
    },
    {
      "topic": "Ājñāpatra",
      "title": "https://en.bharatpedia.org/wiki/Adnyapatra",
      "desc": "",
      "link": "https://en.bharatpedia.org/wiki/Adnyapatra"
    },
    {
      "topic": "Ājñāpatra",
      "title": "https://www.dharmadispatch.in/tag/ramachandra-pant-s-ajnapatra",
      "desc": "",
      "link": "https://www.dharmadispatch.in/tag/ramachandra-pant-s-ajnapatra"
    },
    {
      "topic": "Bārhaspatyasūtra",
      "title": "https://www.ebharatisampat.in/readbook3.php?bookid=Njk5NzU5MjkzODA5MDA1&pageno=MjI0MjQyNjk5NTk=#",
      "desc": "",
      "link": "https://www.ebharatisampat.in/readbook3.php?bookid=Njk5NzU5MjkzODA5MDA1&pageno=MjI0MjQyNjk5NTk=#"
    },
    {
      "topic": "Bārhaspatyasūtra",
      "title": "https://archive.org/details/brihaspatisutrao00brharich/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/brihaspatisutrao00brharich/mode/2up"
    },
    {
      "topic": "Bṛhaspatismṛti (Vyavahārakāṇḍa)",
      "title": "https://gretil.sub.uni-goettingen.de/gretil/corpustei/transformations/html/sa_bRhaspatismRti-vyavahArakANDa.htm",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil/corpustei/transformations/html/sa_bRhaspatismRti-vyavahArakANDa.htm"
    },
    {
      "topic": "Bṛhaspatismṛti (Vyavahārakāṇḍa)",
      "title": "https://sanskritlibrary.org/catalogsText/titus/vedic/bps.html",
      "desc": "",
      "link": "https://sanskritlibrary.org/catalogsText/titus/vedic/bps.html"
    },
    {
      "topic": "Budhabhūṣaṇa",
      "title": "https://archive.org/details/Budhbhushanam/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/Budhbhushanam/mode/2up"
    },
    {
      "topic": "Caturvargacintāmaṇi",
      "title": "https://archive.org/details/in.ernet.dli.2015.424417/page/n31/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.424417/page/n31/mode/2up"
    },
    {
      "topic": "Caturvargacintāmaṇi",
      "title": "https://archive.org/details/dli.ernet.496489/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/dli.ernet.496489/mode/2up"
    },
    {
      "topic": "Caturvargacintāmaṇi",
      "title": "https://archive.org/details/in.ernet.dli.2015.311920/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.311920/mode/2up"
    },
    {
      "topic": "Caturvargacintāmaṇi",
      "title": "https://archive.org/details/in.ernet.dli.2015.424420/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.424420/mode/2up"
    },
    {
      "topic": "Daṇḍanītiprakaraṇa",
      "title": "https://archive.org/details/dandanitiprakaranamkesavapanditabendreyv.s./mode/2up",
      "desc": "",
      "link": "https://archive.org/details/dandanitiprakaranamkesavapanditabendreyv.s./mode/2up"
    },
    {
      "topic": "Dhammapāda",
      "title": "https://www.wisdomlib.org/buddhism/book/dhammapada-illustrated",
      "desc": "",
      "link": "https://www.wisdomlib.org/buddhism/book/dhammapada-illustrated"
    },
    {
      "topic": "Dhammapāda",
      "title": "https://archive.org/details/dhammapadacollection01ml/page/n9/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/dhammapadacollection01ml/page/n9/mode/2up"
    },
    {
      "topic": "Dvātriṃśatputtalikāsiṃhāsana",
      "title": "https://archive.org/details/ybrq_dvatrimsat-puttalika-simhasanam-with-tika-sons-of-jivananda-vidyasagara-1938-jiv/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/ybrq_dvatrimsat-puttalika-simhasanam-with-tika-sons-of-jivananda-vidyasagara-1938-jiv/mode/2up"
    },
    {
      "topic": "Dvātriṃśatputtalikāsiṃhāsana",
      "title": "https://archive.org/details/dwatrimshatputtalikasimhasana32dolls_202001/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/dwatrimshatputtalikasimhasana32dolls_202001/mode/2up"
    },
    {
      "topic": "Dvātriṃśatputtalikāsiṃhāsana",
      "title": "https://archive.org/details/dli.ernet.50308/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/dli.ernet.50308/mode/2up"
    },
    {
      "topic": "Hitopadeśa",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/class/hitopad.html",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/class/hitopad.html"
    },
    {
      "topic": "Hitopadeśa",
      "title": "https://www.wisdomlib.org/hinduism/book/hitopadesha-sanskrit",
      "desc": "",
      "link": "https://www.wisdomlib.org/hinduism/book/hitopadesha-sanskrit"
    },
    {
      "topic": "Hitopadeśa",
      "title": "https://www.wisdomlib.org/hinduism/book/the-book-of-good-counsels",
      "desc": "",
      "link": "https://www.wisdomlib.org/hinduism/book/the-book-of-good-counsels"
    },
    {
      "topic": "Hitopadeśa",
      "title": "https://dharmawiki.org/index.php/Hitopadesha_(%E0%A4%B9%E0%A4%BF%E0%A4%A4%E0%A5%8B%E0%A4%AA%E0%A4%A6%E0%A5%87%E0%A4%B6)",
      "desc": "",
      "link": "https://dharmawiki.org/index.php/Hitopadesha_(%E0%A4%B9%E0%A4%BF%E0%A4%A4%E0%A5%8B%E0%A4%AA%E0%A4%A6%E0%A5%87%E0%A4%B6)"
    },
    {
      "topic": "Jātakamālā",
      "title": "https://gretil.sub.uni-goettingen.de/gretil/corpustei/transformations/html/sa_AryazUra-jAtakamAlA.htm",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil/corpustei/transformations/html/sa_AryazUra-jAtakamAlA.htm"
    },
    {
      "topic": "Jātakamālā",
      "title": "https://ancient-buddhist-texts.net/English-Texts/Garland-of-Birth-Stories/index.htm",
      "desc": "",
      "link": "https://ancient-buddhist-texts.net/English-Texts/Garland-of-Birth-Stories/index.htm"
    },
    {
      "topic": "Jātakamālā",
      "title": "https://archive.org/details/gatakamalaorgarl00arya/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/gatakamalaorgarl00arya/mode/2up"
    },
    {
      "topic": "Kāmandakīya-nītisāra",
      "title": "https://sites.utexas.edu/sanskrit/resources/dharmasastra/nitisara-kamandaki/",
      "desc": "",
      "link": "https://sites.utexas.edu/sanskrit/resources/dharmasastra/nitisara-kamandaki/"
    },
    {
      "topic": "Kāmandakīya-nītisāra",
      "title": "https://archive.org/details/in.ernet.dli.2015.424377",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.424377"
    },
    {
      "topic": "Kāmandakīya-nītisāra",
      "title": "https://archive.org/details/kamandakiyanitis00kamarich/kamandakiyanitis00kamarich/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/kamandakiyanitis00kamarich/kamandakiyanitis00kamarich/mode/2up"
    },
    {
      "topic": "Kāmandakīya-nītisāra",
      "title": "https://shodhganga.inflibnet.ac.in/handle/10603/335877",
      "desc": "",
      "link": "https://shodhganga.inflibnet.ac.in/handle/10603/335877"
    },
    {
      "topic": "Kāmandakīya-nītisāra",
      "title": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/niti/kamandkiya-nitisar",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/niti/kamandkiya-nitisar"
    },
    {
      "topic": "Kātyāyanasmṛti",
      "title": "https://www.wisdomlib.org/hinduism/book/kathasaritsagara-the-ocean-of-story/d/doc64287.html?utm_source=chatgpt.com",
      "desc": "",
      "link": "https://www.wisdomlib.org/hinduism/book/kathasaritsagara-the-ocean-of-story/d/doc64287.html?utm_source=chatgpt.com"
    },
    {
      "topic": "Laghvarhannīti",
      "title": "https://gretil.sub.uni-goettingen.de/gretil/corpustei/transformations/html/sa_somadeva-kathAsaritsAgara.htm",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil/corpustei/transformations/html/sa_somadeva-kathAsaritsAgara.htm"
    },
    {
      "topic": "Mānasollāsa",
      "title": "https://archive.org/details/dli.ernet.496519/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/dli.ernet.496519/mode/2up"
    },
    {
      "topic": "Mānasollāsa",
      "title": "https://archive.org/details/in.ernet.dli.2015.208789/page/n7/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.208789/page/n7/mode/2up"
    },
    {
      "topic": "Manusmṛti",
      "title": "https://www.wisdomlib.org/hinduism/book/manusmriti-with-the-commentary-of-medhatithi",
      "desc": "",
      "link": "https://www.wisdomlib.org/hinduism/book/manusmriti-with-the-commentary-of-medhatithi"
    },
    {
      "topic": "Manusmṛti",
      "title": "https://sanskritdocuments.org/doc_z_misc_sociology_astrology/manu.html",
      "desc": "",
      "link": "https://sanskritdocuments.org/doc_z_misc_sociology_astrology/manu.html"
    },
    {
      "topic": "Manusmṛti",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/manu.html",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/manu.html"
    },
    {
      "topic": "Manusmṛti",
      "title": "https://vedicreserve.miu.edu/smriti/",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/smriti/"
    },
    {
      "topic": "Nāradasmṛti",
      "title": "https://gretil.sub.uni-goettingen.de/gretil/corpustei/transformations/html/sa_nAradasmRti.htm",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil/corpustei/transformations/html/sa_nAradasmRti.htm"
    },
    {
      "topic": "Nāradasmṛti",
      "title": "https://archive.org/details/pli.kerala.rare.13863/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/pli.kerala.rare.13863/mode/2up"
    },
    {
      "topic": "Nāradasmṛti",
      "title": "https://sanskritlibrary.org/catalogsText/titus/vedic/naraddhs.html",
      "desc": "",
      "link": "https://sanskritlibrary.org/catalogsText/titus/vedic/naraddhs.html"
    },
    {
      "topic": "Nītidīpikā",
      "title": "https://archive.org/details/niti-dipika-by-shri-tara-charan-sharma-1890-varanasi-jangamwadi-math-collection/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/niti-dipika-by-shri-tara-charan-sharma-1890-varanasi-jangamwadi-math-collection/mode/2up"
    },
    {
      "topic": "Nītikalpataru",
      "title": "https://jainqq.org/booktext/Niti_Kalptaru_Romanized/020510",
      "desc": "",
      "link": "https://jainqq.org/booktext/Niti_Kalptaru_Romanized/020510"
    },
    {
      "topic": "Nītimañjarī",
      "title": "https://www.ebharatisampat.in/readpdf.php?id=MDU5NDU2NjYzMDg1MTA1",
      "desc": "",
      "link": "https://www.ebharatisampat.in/readpdf.php?id=MDU5NDU2NjYzMDg1MTA1"
    },
    {
      "topic": "Nītimayūkha",
      "title": "https://archive.org/details/in.ernet.dli.2015.405707",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.405707"
    },
    {
      "topic": "Nītimayūkha",
      "title": "https://archive.org/details/nWqL_niti-mayukha-by-nilkant-bhatta-edited-by-mahadev-gangadhar-bakre-and-venkatesh-r/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/nWqL_niti-mayukha-by-nilkant-bhatta-edited-by-mahadev-gangadhar-bakre-and-venkatesh-r/mode/2up"
    },
    {
      "topic": "Nītimayūkha",
      "title": "https://www.ebharatisampat.in/readpdf.php?id=ODc5MTUzNDY0NDgwOTk0",
      "desc": "",
      "link": "https://www.ebharatisampat.in/readpdf.php?id=ODc5MTUzNDY0NDgwOTk0"
    },
    {
      "topic": "Nītiprakāśikā",
      "title": "https://www.wisdomlib.org/hinduism/essay/nitiprakasika-critical-analysis",
      "desc": "",
      "link": "https://www.wisdomlib.org/hinduism/essay/nitiprakasika-critical-analysis"
    },
    {
      "topic": "Nītiprakāśikā",
      "title": "https://archive.org/details/in.ernet.dli.2015.217444/page/n9/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.217444/page/n9/mode/2up"
    },
    {
      "topic": "Nītiśataka",
      "title": "https://archive.org/details/ntisatakaandvai00gurjgoog/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/ntisatakaandvai00gurjgoog/mode/2up"
    },
    {
      "topic": "Nītiśataka",
      "title": "https://archive.org/details/in.ernet.dli.2015.408096/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.408096/mode/2up"
    },
    {
      "topic": "Nītiśataka",
      "title": "https://sanskritdocuments.org/doc_subhaashita/BhartrihariNitiShatakam.pdf?utm",
      "desc": "",
      "link": "https://sanskritdocuments.org/doc_subhaashita/BhartrihariNitiShatakam.pdf?utm"
    },
    {
      "topic": "Nītiśataka",
      "title": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/niti/neeti-shatak",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/niti/neeti-shatak"
    },
    {
      "topic": "Nītivākyāmṛta",
      "title": "https://archive.org/details/in.ernet.dli.2015.342232/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.342232/mode/2up"
    },
    {
      "topic": "Nṛsiṃhaprasāda (Vyavahārasāra)",
      "title": "https://archive.org/details/in.ernet.dli.2015.486446/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.486446/mode/2up"
    },
    {
      "topic": "Pañcatantra",
      "title": "https://shreevatsa.net/panchatantra/",
      "desc": "",
      "link": "https://shreevatsa.net/panchatantra/"
    },
    {
      "topic": "Pañcatantra",
      "title": "https://archive.org/details/PanchatantraSanskritHindi-JpMishra1910/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/PanchatantraSanskritHindi-JpMishra1910/mode/2up"
    },
    {
      "topic": "Pañcatantra",
      "title": "https://www.panchatantra-sanskrit.com/home",
      "desc": "",
      "link": "https://www.panchatantra-sanskrit.com/home"
    },
    {
      "topic": "Pañcatantra",
      "title": "https://www.wisdomlib.org/hinduism/essay/panchatantra-a-reflex-of-arthashastra",
      "desc": "",
      "link": "https://www.wisdomlib.org/hinduism/essay/panchatantra-a-reflex-of-arthashastra"
    },
    {
      "topic": "Rājadharmakaustubha",
      "title": "https://archive.org/details/in.ernet.dli.2015.282685/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.282685/mode/2up"
    },
    {
      "topic": "Rājadharmakaustubha",
      "title": "https://archive.org/details/dli.ernet.16468/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/dli.ernet.16468/mode/2up"
    },
    {
      "topic": "Rājanītiratnākara",
      "title": "https://archive.org/details/dli.ernet.507714/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/dli.ernet.507714/mode/2up"
    },
    {
      "topic": "Smṛticandrikā (Vyavahārakāṇḍa)",
      "title": "https://archive.org/details/in.ernet.dli.2015.486481/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.486481/mode/2up"
    },
    {
      "topic": "Smṛticandrikā (Vyavahārakāṇḍa)",
      "title": "https://archive.org/details/in.ernet.dli.2015.486482/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.486482/mode/2up"
    },
    {
      "topic": "Śukranīti",
      "title": "https://www.wisdomlib.org/hinduism/book/shukra-niti-by-shukracharya",
      "desc": "",
      "link": "https://www.wisdomlib.org/hinduism/book/shukra-niti-by-shukracharya"
    },
    {
      "topic": "Śukranīti",
      "title": "https://archive.org/details/in.ernet.dli.2015.170968/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.170968/mode/2up"
    },
    {
      "topic": "Śukranīti",
      "title": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/niti/sukra-niti",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/niti/sukra-niti"
    },
    {
      "topic": "Tirukkuṟaḷ",
      "title": "https://www.thirukkural.net/en/index.html",
      "desc": "",
      "link": "https://www.thirukkural.net/en/index.html"
    },
    {
      "topic": "Tirukkuṟaḷ",
      "title": "https://www.thirukural.ai/",
      "desc": "",
      "link": "https://www.thirukural.ai/"
    },
    {
      "topic": "Tirukkuṟaḷ",
      "title": "https://thirukkural.gokulnath.com/#/thirukkuralchapters/1/thirukkurals",
      "desc": "",
      "link": "https://thirukkural.gokulnath.com/#/thirukkuralchapters/1/thirukkurals"
    },
    {
      "topic": "Tirukkuṟaḷ",
      "title": "https://www.wisdomlib.org/hinduism/book/tirukkural-thirukkural",
      "desc": "",
      "link": "https://www.wisdomlib.org/hinduism/book/tirukkural-thirukkural"
    },
    {
      "topic": "Uttarādhyayanasūtra-s",
      "title": "https://www.jainebooks.org/books/12678/jaina-sutras-vol-2-of-2-translated-from-prakrit-the-uttaradhyayana-sutra-the-sutrakritanga-sutr",
      "desc": "",
      "link": "https://www.jainebooks.org/books/12678/jaina-sutras-vol-2-of-2-translated-from-prakrit-the-uttaradhyayana-sutra-the-sutrakritanga-sutr"
    },
    {
      "topic": "Uttarādhyayanasūtra-s",
      "title": "https://www.wisdomlib.org/jainism/book/uttaradhyayana-sutra",
      "desc": "",
      "link": "https://www.wisdomlib.org/jainism/book/uttaradhyayana-sutra"
    },
    {
      "topic": "Uttarādhyayanasūtra-s",
      "title": "https://jainworld.jainworld.com/JWEnglish/Jain%20Sutras_Part%202.pdf",
      "desc": "",
      "link": "https://jainworld.jainworld.com/JWEnglish/Jain%20Sutras_Part%202.pdf"
    },
    {
      "topic": "Vīramitrodaya (Rājanītiprakāśa)",
      "title": "https://archive.org/details/viramitrodaya/viramitrodaya_06/",
      "desc": "",
      "link": "https://archive.org/details/viramitrodaya/viramitrodaya_06/"
    },
    {
      "topic": "Vivādacintāmaṇi",
      "title": "https://archive.org/details/in.ernet.dli.2015.504856/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.504856/mode/2up"
    },
    {
      "topic": "Vivādacintāmaṇi",
      "title": "https://archive.org/details/vivadachintamani00vcas/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/vivadachintamani00vcas/mode/2up"
    },
    {
      "topic": "Vṛddha-Cāṇakyanītisamuccaya",
      "title": "https://sanskritdocuments.org/english/chaaNakyaNiti.pdf",
      "desc": "",
      "link": "https://sanskritdocuments.org/english/chaaNakyaNiti.pdf"
    },
    {
      "topic": "Vyavahāramālā",
      "title": "https://www.wisdomlib.org/hinduism/essay/vyavaharamala-a-text-on-indian-jurisprudence/ocr/1457529/1#pages",
      "desc": "",
      "link": "https://www.wisdomlib.org/hinduism/essay/vyavaharamala-a-text-on-indian-jurisprudence/ocr/1457529/1#pages"
    },
    {
      "topic": "Vyavahāramālā",
      "title": "https://shodhganga.inflibnet.ac.in/handle/10603/135998",
      "desc": "",
      "link": "https://shodhganga.inflibnet.ac.in/handle/10603/135998"
    },
    {
      "topic": "Vyavahāramayūkha",
      "title": "https://archive.org/details/in.ernet.dli.2015.283861/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.283861/mode/2up"
    },
    {
      "topic": "Vyavahāramayūkha",
      "title": "https://archive.org/details/in.ernet.dli.2015.283860/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.283860/mode/2up"
    },
    {
      "topic": "Vyavahāranirṇaya",
      "title": "https://archive.org/details/in.ernet.dli.2015.485928/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.485928/mode/2up"
    },
    {
      "topic": "Vyavahāranirṇaya",
      "title": "https://archive.org/details/in.gov.ignca.7884/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.gov.ignca.7884/mode/2up"
    },
    {
      "topic": "Vyavahāraprakāśa",
      "title": "https://www.ndl.gov.in/ch_document/wel/wel/wplbn0082107551",
      "desc": "",
      "link": "https://www.ndl.gov.in/ch_document/wel/wel/wplbn0082107551"
    },
    {
      "topic": "Vyavahāratattva",
      "title": "https://archive.org/details/in.ernet.dli.2015.405577/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.405577/mode/2up"
    },
    {
      "topic": "Yājñavalkyasmṛti",
      "title": "https://vedicreserve.miu.edu/smriti/06Yagyavalkya_Smriti.pdf",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/smriti/06Yagyavalkya_Smriti.pdf"
    },
    {
      "topic": "Yājñavalkyasmṛti",
      "title": "https://www.wisdomlib.org/hinduism/book/yajnavalkya-smriti-with-mitakshara-and-viramitrodaya",
      "desc": "",
      "link": "https://www.wisdomlib.org/hinduism/book/yajnavalkya-smriti-with-mitakshara-and-viramitrodaya"
    },
    {
      "topic": "Yājñavalkyasmṛti",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/ys.html",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/vedic/ys.html"
    },
    {
      "topic": "Yājñavalkyasmṛti",
      "title": "https://gretil.sub.uni-goettingen.de/gretil/corpustei/transformations/html/sa_yAjJavalkyasmRti.htm",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil/corpustei/transformations/html/sa_yAjJavalkyasmRti.htm"
    },
    {
      "topic": "Yājñavalkyasmṛti",
      "title": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/smrti/yagyavalkya-smriti",
      "desc": "",
      "link": "https://www.veducation.world/library/Sastra-%E0%A4%B6%E0%A4%BE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%8D%E0%A4%B0/smrti/yagyavalkya-smriti"
    },
    {
      "topic": "Yuktikalpataru",
      "title": "https://archive.org/details/in.ernet.dli.2015.513517/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.513517/mode/2up"
    }
  ],
  "B 7 - Medical and Health sciences": [
    {
      "topic": "Āyurveda",
      "title": "https://www.carakasamhitaonline.com/",
      "desc": "",
      "link": "https://www.carakasamhitaonline.com/"
    },
    {
      "topic": "Āyurveda",
      "title": "https://www.sanskritlibrary.org/catalogsText/titus/class/vagbhahs",
      "desc": "",
      "link": "https://www.sanskritlibrary.org/catalogsText/titus/class/vagbhahs"
    },
    {
      "topic": "Āyurveda",
      "title": "https://vedicreserve.miu.edu/charak_samhita",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/charak_samhita"
    },
    {
      "topic": "Āyurveda",
      "title": "https://vedicheritage.gov.in/medicine/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/medicine/"
    },
    {
      "topic": "Āyurveda",
      "title": "https://www.brhat.in/library_books/ayurvedaadistinctiveapproachtohealthanddisease",
      "desc": "",
      "link": "https://www.brhat.in/library_books/ayurvedaadistinctiveapproachtohealthanddisease"
    },
    {
      "topic": "Āyurveda",
      "title": "https://github.com/sanskrit/raw_etexts/tree/master/AyurvedaH",
      "desc": "",
      "link": "https://github.com/sanskrit/raw_etexts/tree/master/AyurvedaH"
    },
    {
      "topic": "Āyurveda",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#medicine",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#medicine"
    },
    {
      "topic": "Āyurveda",
      "title": "https://www.veducation.world/library/Vedic-Studies-अन्‍य-वेदांग/ayurveda",
      "desc": "",
      "link": "https://www.veducation.world/library/Vedic-Studies-%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%AF-%E0%A4%B5%E0%A5%87%E0%A4%A6%E0%A4%BE%E0%A4%82%E0%A4%97/ayurveda"
    },
    {
      "topic": "Āyurveda",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#Ayur",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#Ayur"
    },
    {
      "topic": "Āyurveda",
      "title": "http://niimh.nic.in/ebooks/ecaraka",
      "desc": "Caraka Saṃhita",
      "link": "http://niimh.nic.in/ebooks/ecaraka"
    },
    {
      "topic": "Āyurveda",
      "title": "https://niimh.nic.in/ebooks/esushruta/?mod=search",
      "desc": "Śuśruta Saṃhita",
      "link": "https://niimh.nic.in/ebooks/esushruta/?mod=search"
    },
    {
      "topic": "Āyurveda",
      "title": "http://niimh.nic.in/ebooks/madhavanidana/index.php",
      "desc": "Madhava Nidana",
      "link": "http://niimh.nic.in/ebooks/madhavanidana/index.php"
    },
    {
      "topic": "Āyurveda",
      "title": "http://niimh.nic.in/ebooks/e-Nighantu/index.php",
      "desc": "Nighanṭu-s",
      "link": "http://niimh.nic.in/ebooks/e-Nighantu/index.php"
    }
  ],
  "B 8 - Culinary, Nutritional and Pharmacological Sciences": [
    {
      "topic": "Food and Dietics \n(Bhojana-kutūhala, Kṣema-kutūhala)",
      "title": "https://ksri.in/ebooks/books/01JRA1MQCRM0WXADVTF82QJ96H",
      "desc": "",
      "link": "https://ksri.in/ebooks/books/01JRA1MQCRM0WXADVTF82QJ96H"
    }
  ],
  "B 9 - Agricultural Science, Veterinary and animal husbandry": [
    {
      "topic": "Botany (Vṛkṣāyurveda)",
      "title": "https://archive.org/details/vrikshaayurvedaatreatiseonplantsciencesircarn.n.romasarkarsatgurupublications_48_v/page/n3/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/vrikshaayurvedaatreatiseonplantsciencesircarn.n.romasarkarsatgurupublications_48_v/page/n3/mode/2up"
    },
    {
      "topic": "Botany (Vṛkṣāyurveda)",
      "title": "https://archive.org/details/Vrikshayurveda/page/n5/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/Vrikshayurveda/page/n5/mode/2up"
    },
    {
      "topic": "Botany (Vṛkṣāyurveda)",
      "title": "https://archive.org/details/Lokopakara/page/n7/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/Lokopakara/page/n7/mode/2up"
    },
    {
      "topic": "Kṛṣi-śāstra",
      "title": "https://vedicheritage.gov.in/agriculture/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/agriculture/"
    },
    {
      "topic": "Kṛṣi-śāstra",
      "title": "https://archive.org/details/Kashyapiyakrishisukti/page/n3/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/Kashyapiyakrishisukti/page/n3/mode/2up"
    },
    {
      "topic": "Kṛṣi-śāstra",
      "title": "https://archive.org/details/in.ernet.dli.2015.62133/page/n1/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/in.ernet.dli.2015.62133/page/n1/mode/2up"
    },
    {
      "topic": "Kṛṣi-śāstra",
      "title": "https://books.google.co.in/books?id=FvjZVwYVmNcC&pg=PR3&source=gbs_selected_pages&cad=1#v=onepage&q&f=false",
      "desc": "",
      "link": "https://books.google.co.in/books?id=FvjZVwYVmNcC&pg=PR3&source=gbs_selected_pages&cad=1#v=onepage&q&f=false"
    },
    {
      "topic": "Kṛṣi-śāstra",
      "title": "https://ksri.in/ebooks/books/01JGXM3P97A355QGJFGYGN00JV",
      "desc": "",
      "link": "https://ksri.in/ebooks/books/01JGXM3P97A355QGJFGYGN00JV"
    },
    {
      "topic": "Kṛṣi-śāstra",
      "title": "https://archive.org/details/vrikshaayurvedaatreatiseonplantsciencesircarn.n.romasarkarsatgurupublications_48_v/page/n3/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/vrikshaayurvedaatreatiseonplantsciencesircarn.n.romasarkarsatgurupublications_48_v/page/n3/mode/2up"
    },
    {
      "topic": "Kṛṣi-śāstra",
      "title": "https://archive.org/details/Vrikshayurveda/page/n5/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/Vrikshayurveda/page/n5/mode/2up"
    },
    {
      "topic": "Kṛṣi-śāstra",
      "title": "https://archive.org/details/Lokopakara/page/n7/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/Lokopakara/page/n7/mode/2up"
    }
  ],
  "B 10 - Performing Arts": [
    {
      "topic": "Nāṭyaśāstra",
      "title": "https://github.com/sanskrit/raw_etexts/tree/master/jyotiSham",
      "desc": "",
      "link": "https://github.com/sanskrit/raw_etexts/tree/master/jyotiSham"
    },
    {
      "topic": "Nāṭyaśāstra",
      "title": "https://sanskritdocuments.org/sanskrit/natyashastra/",
      "desc": "",
      "link": "https://sanskritdocuments.org/sanskrit/natyashastra/"
    },
    {
      "topic": "Nāṭyaśāstra",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#dance",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#dance"
    },
    {
      "topic": "Nāṭyaśāstra",
      "title": "https://vedicreserve.miu.edu/gandharva_veda/natya_shastra.pdf",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/gandharva_veda/natya_shastra.pdf"
    },
    {
      "topic": "Nāṭyaśāstra",
      "title": "https://gretil.sub.uni-goettingen.de/gretil.html#Natya",
      "desc": "",
      "link": "https://gretil.sub.uni-goettingen.de/gretil.html#Natya"
    },
    {
      "topic": "Gāndharva veda",
      "title": "https://vedicreserve.miu.edu/gandharva_veda",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/gandharva_veda"
    }
  ],
  "B 11 - Mechanical & Digital Design & Engineering": [
    {
      "topic": "",
      "title": "Note - Currently, no links are available. We welcome suggestions from users.",
      "desc": "",
      "link": ""
    }
  ],
  "B 12 - Civil and Architectural Science": [
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://vedicreserve.miu.edu/sthapatya_veda",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/sthapatya_veda"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://vedicreserve.miu.edu/sthapatya_veda/manasara.pdf",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/sthapatya_veda/manasara.pdf"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://vedicreserve.miu.edu/sthapatya_veda/mayamatam_vastu_shastra.pdf",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/sthapatya_veda/mayamatam_vastu_shastra.pdf"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://vedicreserve.miu.edu/sthapatya_veda/vishvakarma_vastu_shastra.pdf",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/sthapatya_veda/vishvakarma_vastu_shastra.pdf"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://vedicreserve.miu.edu/sthapatya_veda/Kashyapa_Shilpa_Shastra.pdf",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/sthapatya_veda/Kashyapa_Shilpa_Shastra.pdf"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://vedicreserve.miu.edu/sthapatya_veda/samarangana_sutradhara.pdf",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/sthapatya_veda/samarangana_sutradhara.pdf"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://vedicreserve.miu.edu/sthapatya_veda/vastusutra_upanishad.pdf",
      "desc": "",
      "link": "https://vedicreserve.miu.edu/sthapatya_veda/vastusutra_upanishad.pdf"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://www.veducation.world/library/Vedic-Studies-अन्‍य-वेदांग/vastu",
      "desc": "",
      "link": "https://www.veducation.world/library/Vedic-Studies-%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%AF-%E0%A4%B5%E0%A5%87%E0%A4%A6%E0%A4%BE%E0%A4%82%E0%A4%97/vastu"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://github.com/sanskrit/raw_etexts/tree/master/AgamAH",
      "desc": "",
      "link": "https://github.com/sanskrit/raw_etexts/tree/master/AgamAH"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://archive.org/details/MN003265AgamaShastraVivaranShankararyaSharadaManuscriptsAtKurukshetraUniversity/page/n5/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/MN003265AgamaShastraVivaranShankararyaSharadaManuscriptsAtKurukshetraUniversity/page/n5/mode/2up"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://archive.org/details/ythv_the-agama-shastra-by-gaudapada-edited-translated-and-annotated-by-vidhushekhara-",
      "desc": "",
      "link": "https://archive.org/details/ythv_the-agama-shastra-by-gaudapada-edited-translated-and-annotated-by-vidhushekhara-"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://archive.org/details/visvavallabha-nalini-s-ed./page/50/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/visvavallabha-nalini-s-ed./page/50/mode/2up"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://www.historyjournal.net/article/433/7-6-6-815.pdf",
      "desc": "",
      "link": "https://www.historyjournal.net/article/433/7-6-6-815.pdf"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#sculpture",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#sculpture"
    },
    {
      "topic": "Śilpa-śāstra, Vāstu-śāstra, Temple Architecture, Sthāpatya",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#architecture_and_engineering",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#architecture_and_engineering"
    }
  ],
  "B 13 - Fine Arts and Sculpture": [
    {
      "topic": "",
      "title": "Note - Currently, no links are available. We welcome suggestions from users.",
      "desc": "",
      "link": ""
    }
  ],
  "B 14 - Chemical, Metallurgical & Material Sciences": [
    {
      "topic": "Chemistry & Metallurgy (Rāsāyanika śāstra, Loha śāstra, Dravyavijñāna)",
      "title": "https://www.sanskrit.nic.in/about_sanskrit.php#chemistry",
      "desc": "",
      "link": "https://www.sanskrit.nic.in/about_sanskrit.php#chemistry"
    },
    {
      "topic": "Chemistry & Metallurgy (Rāsāyanika śāstra, Loha śāstra, Dravyavijñāna)",
      "title": "https://samskritifoundation.org/product/metallurgy-in-indian-through-the-ages/",
      "desc": "",
      "link": "https://samskritifoundation.org/product/metallurgy-in-indian-through-the-ages/"
    },
    {
      "topic": "Chemistry & Metallurgy (Rāsāyanika śāstra, Loha śāstra, Dravyavijñāna)",
      "title": "https://vedicheritage.gov.in/vedic-heritage-in-present-context/metallurgy/",
      "desc": "",
      "link": "https://vedicheritage.gov.in/vedic-heritage-in-present-context/metallurgy/"
    },
    {
      "topic": "Chemistry & Metallurgy (Rāsāyanika śāstra, Loha śāstra, Dravyavijñāna)",
      "title": "https://archive.org/details/uvhc_rasa-paddhati-by-shribindhu-and-loha-sarvaswam-by-sureswar-1925-bombay-vaidya-jadavji-trikamji/page/n17/mode/2up",
      "desc": "",
      "link": "https://archive.org/details/uvhc_rasa-paddhati-by-shribindhu-and-loha-sarvaswam-by-sureswar-1925-bombay-vaidya-jadavji-trikamji/page/n17/mode/2up"
    }
  ],
  "B 15 - Fashion and Interior Design": [
    {
      "topic": "",
      "title": "Note - Currently, no links are available. We welcome suggestions from users.",
      "desc": "",
      "link": ""
    }
  ],
  "B 16 - Edutainment Sciences": [
    {
      "topic": "",
      "title": "Note - Currently, no links are available. We welcome suggestions from users.",
      "desc": "",
      "link": ""
    }
  ],
  "C 1 - Digitisation of Tools for Typing, OCR, Fonts": [
    {
      "topic": "a. Windows",
      "title": "https://www.pramukhime.com/windows-application",
      "desc": "Windows Indic Phonetic Keyboard (built-in Microsoft) – 10 Indian Languages. Free, simple, Unicode-compliant, available in Windows 10 & 11",
      "link": "https://www.pramukhime.com/windows-application"
    },
    {
      "topic": "a. Windows",
      "title": "https://www.azhagi.com/",
      "desc": "Windows Indic Phonetic Keyboard (built-in Microsoft) – 10 Indian Languages. Free, simple, Unicode-compliant, available in Windows 10 & 11",
      "link": "https://www.azhagi.com/"
    },
    {
      "topic": "a. Windows",
      "title": "https://baraha.com/main.php",
      "desc": "Windows Indic Phonetic Keyboard (built-in Microsoft) – 10 Indian Languages. Free, simple, Unicode-compliant, available in Windows 10 & 11",
      "link": "https://baraha.com/main.php"
    },
    {
      "topic": "b. Smartphones: Android & iOS",
      "title": "https://google-indic-keyboard.en.softonic.com/android#google_vignette",
      "desc": "Google Indic Keyboard / Gboard – Best everyday typing, predictive",
      "link": "https://google-indic-keyboard.en.softonic.com/android#google_vignette"
    },
    {
      "topic": "b. Smartphones: Android & iOS",
      "title": "http://idid.in/",
      "desc": "svaracakra (Android) – Developed by IIT-B for multiple indic scripts -",
      "link": "http://idid.in/"
    },
    {
      "topic": "b. Smartphones: Android & iOS",
      "title": "https://apps.apple.com/tr/app/sanskrittypist/id6450332512",
      "desc": "SanskritTypist (iOS) – Excellent for both Devanāgarī & IAST typing",
      "link": "https://apps.apple.com/tr/app/sanskrittypist/id6450332512"
    },
    {
      "topic": "c. WEB / Browser",
      "title": "https://google-input-tools.updatestar.com/",
      "desc": ">Google Input Tools - Predictive typing, hundreds of languages supported",
      "link": "https://google-input-tools.updatestar.com/"
    },
    {
      "topic": "c. WEB / Browser",
      "title": "https://www.google.com/inputtools/",
      "desc": ">Google Input Tools - Predictive typing, hundreds of languages supported",
      "link": "https://www.google.com/inputtools/"
    },
    {
      "topic": "c. WEB / Browser",
      "title": "https://www.lexilogos.com/keyboard/",
      "desc": ">Google Input Tools - Predictive typing, hundreds of languages supported",
      "link": "https://www.lexilogos.com/keyboard/"
    },
    {
      "topic": "d. Cross-Platform Tool for IKS Work",
      "title": "https://keyman.com/",
      "desc": "Cross-Platform: Windows • macOS • Linux • Android • iOS\nMultiple Keyboards: Phonetic • IAST • INSCRIPT • Custom saṃskṛta layouts\nUnicode Output: Works in any app — Word, PPT, Browser, InDesign\nExpandable: Install specialized saṃskṛta/Vedic keyboards, scripts like śāradā, grantha, etc.",
      "link": "https://keyman.com/"
    },
    {
      "topic": "Direct Input - Voice Typing",
      "title": "https://bhashini.gov.in/",
      "desc": "o  Hindi, Tamil, Telugu, Marathi, Kannada",
      "link": "https://bhashini.gov.in/"
    },
    {
      "topic": "Conversion – Scripts",
      "title": "https://www.learnsanskrit.org/tools/sanscript/",
      "desc": "",
      "link": "https://www.learnsanskrit.org/tools/sanscript/"
    },
    {
      "topic": "Conversion – Scripts",
      "title": "https://aksharamukha.appspot.com/converter",
      "desc": "",
      "link": "https://aksharamukha.appspot.com/converter"
    },
    {
      "topic": "Conversion – Scripts",
      "title": "https://www.yesvedanta.com/keyswap/",
      "desc": "",
      "link": "https://www.yesvedanta.com/keyswap/"
    },
    {
      "topic": "Conversion – Scripts",
      "title": "https://anuvaad.bhashini.gov.in/",
      "desc": "",
      "link": "https://anuvaad.bhashini.gov.in/"
    },
    {
      "topic": "Conversion – Scripts",
      "title": "https://dharmamitra.org/",
      "desc": "",
      "link": "https://dharmamitra.org/"
    },
    {
      "topic": "Conversion – Scripts",
      "title": "https://translate.google.com/",
      "desc": "",
      "link": "https://translate.google.com/"
    },
    {
      "topic": "ISO – 15919",
      "title": "https://www.iso.org/standard/28333.html",
      "desc": "Covers Devanāgarī and all other Brahmi-derived Indic scripts, providing a unified Roman transliteration system. (Devanāgarī, Tamil, Telugu, Kannada, Malayalam, Bengali, Gurmukhi, Gujarati, Odia, Sinhala, Grantha, Sharda and many Himalayan and Southeast Asian scripts)\nVery similar to IAST. Additional special sounds like ḻ — Tamil “ழ” (zha)\n ṟ — Tamil “ற”",
      "link": "https://www.iso.org/standard/28333.html"
    },
    {
      "topic": "Conversion - Image / Pdf / Scan",
      "title": "https://ocr.sanskritdictionary.com/#",
      "desc": "",
      "link": "https://ocr.sanskritdictionary.com/#"
    },
    {
      "topic": "Conversion - Image / Pdf / Scan",
      "title": "https://www.i2ocr.com/pdf-ocr-sanskrit",
      "desc": "",
      "link": "https://www.i2ocr.com/pdf-ocr-sanskrit"
    },
    {
      "topic": "Conversion - Image / Pdf / Scan",
      "title": "https://www.adobe.com/in/acrobat/online/pdf-to-jpg",
      "desc": "",
      "link": "https://www.adobe.com/in/acrobat/online/pdf-to-jpg"
    },
    {
      "topic": "Conversion - Image / Pdf / Scan",
      "title": "https://dharmamitra.org/?view=ocr",
      "desc": "",
      "link": "https://dharmamitra.org/?view=ocr"
    },
    {
      "topic": "Conversion - Image / Pdf / Scan",
      "title": "https://tools.simonwillison.net/ocr?language=san",
      "desc": "",
      "link": "https://tools.simonwillison.net/ocr?language=san"
    },
    {
      "topic": "Conversion - Image / Pdf / Scan",
      "title": "https://piocr.com/",
      "desc": "",
      "link": "https://piocr.com/"
    },
    {
      "topic": "a. OCR (after setting up a Google Vision account)",
      "title": "https://skrutable.info/ocr",
      "desc": "Can be used by linking to your personal Google Vision account, first 1000 pages free every month, charged after that",
      "link": "https://skrutable.info/ocr"
    },
    {
      "topic": "a. OCR (after setting up a Google Vision account)",
      "title": "https://chaya.shreevatsa.net/",
      "desc": "Tesseract (Free) + Google Vision (Linked to personal account)",
      "link": "https://chaya.shreevatsa.net/"
    },
    {
      "topic": "a. For Devanāgarī",
      "title": "https://github.com/Sandhi-IITBombay/Shobhika/releases",
      "desc": "",
      "link": "https://github.com/Sandhi-IITBombay/Shobhika/releases"
    },
    {
      "topic": "a. For Devanāgarī",
      "title": "https://adishila.com/fonts/",
      "desc": "",
      "link": "https://adishila.com/fonts/"
    },
    {
      "topic": "a. For Devanāgarī",
      "title": "https://sourceforge.net/projects/devanagarimpdfsiddhantafont/",
      "desc": "",
      "link": "https://sourceforge.net/projects/devanagarimpdfsiddhantafont/"
    },
    {
      "topic": "a. For Devanāgarī",
      "title": "https://salrc.uchicago.edu/resources/fonts/available/sanskrit/sanskrit2003.shtml",
      "desc": "",
      "link": "https://salrc.uchicago.edu/resources/fonts/available/sanskrit/sanskrit2003.shtml"
    },
    {
      "topic": "a. For Devanāgarī",
      "title": "https://fontreach.com/font/aparajita",
      "desc": "",
      "link": "https://fontreach.com/font/aparajita"
    },
    {
      "topic": "b. For web (drive, canva, etc)",
      "title": "https://www.tiro.com/fonts/tiro-devanagari-sanskrit",
      "desc": "",
      "link": "https://www.tiro.com/fonts/tiro-devanagari-sanskrit"
    },
    {
      "topic": "b. For web (drive, canva, etc)",
      "title": "https://fonts.google.com/specimen/Vesper+Libre",
      "desc": "",
      "link": "https://fonts.google.com/specimen/Vesper+Libre"
    },
    {
      "topic": "b. For web (drive, canva, etc)",
      "title": "https://fonts.google.com/specimen/Eczar",
      "desc": "",
      "link": "https://fonts.google.com/specimen/Eczar"
    },
    {
      "topic": "b. For web (drive, canva, etc)",
      "title": "https://fonts.google.com/noto/specimen/Noto+Serif+Devanagari",
      "desc": "",
      "link": "https://fonts.google.com/noto/specimen/Noto+Serif+Devanagari"
    },
    {
      "topic": "c. For IAST",
      "title": "https://fonts.google.com/specimen/Charis+SIL",
      "desc": "",
      "link": "https://fonts.google.com/specimen/Charis+SIL"
    },
    {
      "topic": "c. For IAST",
      "title": "https://fonts.google.com/specimen/Gentium+Plus",
      "desc": "",
      "link": "https://fonts.google.com/specimen/Gentium+Plus"
    },
    {
      "topic": "c. For IAST",
      "title": "https://fonts.google.com/noto/specimen/Noto+Sans",
      "desc": "",
      "link": "https://fonts.google.com/noto/specimen/Noto+Sans"
    },
    {
      "topic": "d. Good Fonts For South Indian Scripts For IKS Work",
      "title": "https://fonts.google.com/noto/specimen/Noto+Sans",
      "desc": "Noto Sans & Noto Serif - Variants are usually compatible for cross-language, Unicode compliant IKS work across languages",
      "link": "https://fonts.google.com/noto/specimen/Noto+Sans"
    },
    {
      "topic": "d. Good Fonts For South Indian Scripts For IKS Work",
      "title": "https://fonts.adobe.com/fonts/noto-serif",
      "desc": "Noto Sans & Noto Serif - Variants are usually compatible for cross-language, Unicode compliant IKS work across languages",
      "link": "https://fonts.adobe.com/fonts/noto-serif"
    },
    {
      "topic": "d. Good Fonts For South Indian Scripts For IKS Work",
      "title": "https://salrc.uchicago.edu/resources/fonts/available/tamil/latha.shtml",
      "desc": "Tamil - Latha and Vijaya Fonts",
      "link": "https://salrc.uchicago.edu/resources/fonts/available/tamil/latha.shtml"
    },
    {
      "topic": "d. Good Fonts For South Indian Scripts For IKS Work",
      "title": "http://typingguru.net/tamil-fonts/vijaya",
      "desc": "Tamil - Latha and Vijaya Fonts",
      "link": "http://typingguru.net/tamil-fonts/vijaya"
    },
    {
      "topic": "d. Good Fonts For South Indian Scripts For IKS Work",
      "title": "https://fonts.google.com/specimen/Baloo+Tamma+2",
      "desc": "Kannada - Baloo Tamma and Nudi Fonts",
      "link": "https://fonts.google.com/specimen/Baloo+Tamma+2"
    },
    {
      "topic": "d. Good Fonts For South Indian Scripts For IKS Work",
      "title": "https://nudityping.com/nudi-fonts-download/",
      "desc": "Kannada - Baloo Tamma and Nudi Fonts",
      "link": "https://nudityping.com/nudi-fonts-download/"
    },
    {
      "topic": "d. Good Fonts For South Indian Scripts For IKS Work",
      "title": "https://fonts.google.com/specimen/Mandali",
      "desc": "Telugu - Mandali and Pothana Fonts",
      "link": "https://fonts.google.com/specimen/Mandali"
    },
    {
      "topic": "d. Good Fonts For South Indian Scripts For IKS Work",
      "title": "https://www.typingguru.net/telugu-fonts/unicode/pothana2000",
      "desc": "Telugu - Mandali and Pothana Fonts",
      "link": "https://www.typingguru.net/telugu-fonts/unicode/pothana2000"
    },
    {
      "topic": "d. Good Fonts For South Indian Scripts For IKS Work",
      "title": "https://fonts.google.com/specimen/Manjari",
      "desc": "Malayalam - Manjari and Rachana Fonts",
      "link": "https://fonts.google.com/specimen/Manjari"
    },
    {
      "topic": "d. Good Fonts For South Indian Scripts For IKS Work",
      "title": "https://fonts.adobe.com/fonts/rachana",
      "desc": "Malayalam - Manjari and Rachana Fonts",
      "link": "https://fonts.adobe.com/fonts/rachana"
    },
    {
      "topic": "chandas Tools",
      "title": "https://www.skrutable.info/",
      "desc": "",
      "link": "https://www.skrutable.info/"
    },
    {
      "topic": "chandas Tools",
      "title": "https://sanskrit.dev/varnamala",
      "desc": "",
      "link": "https://sanskrit.dev/varnamala"
    },
    {
      "topic": "Search Engines",
      "title": "http://sandarbha.sangrah.org/",
      "desc": "",
      "link": "http://sandarbha.sangrah.org/"
    },
    {
      "topic": "Search Engines",
      "title": "http://sanskrit.uohyd.ac.in:8082/searchengine/",
      "desc": "",
      "link": "http://sanskrit.uohyd.ac.in:8082/searchengine/"
    }
  ],
  "C 2 - Computational Tools": [
    {
      "topic": "Samsādhanī",
      "title": "http://sanskrit.uohyd.ac.in",
      "desc": "This website enables one to explore Ancient Sciences and Technologies. Has many tools that provide the basic knowledge of Saṃskṛta grammar related to word formation, Sandhi, Samāsa and Kāraka. One can access the original Saṃskṛta texts with some effort.",
      "link": "http://sanskrit.uohyd.ac.in"
    },
    {
      "topic": "Online Sanskrit tools",
      "title": "https://tdil-dc.in",
      "desc": "This tool provides conversion facility among the romanised transliteration schemes into Devanāgarī and also from Devanāgarī into various romanised transliteration schemes. This site also provides tools for analysis of Sanskrit processing: morphological analysis and generation, segmentation, sandhi splitter, and parsing.",
      "link": "https://tdil-dc.in"
    },
    {
      "topic": "Saṃbhāṣā",
      "title": "https://sambhasha.ksu.ac.in",
      "desc": "The primary intent of this website is to develop various computational tools for Saṃskṛta and allied languages like -\nMahākośa- a kośa data navigation tool.\nĀyussaṃkṛtam-Courseware for Āyurvedic Medical students.\nTarkasaṅgrahaḥ Ontologicalknowledge representation\nVāṅmayī-e Create text – explore the meaning.\nSāṅgaṇikapāli-Pali language tools\nPrācīnanyāyaḥ-Ontological knowledge representation\nSandhi Splitting tool \nBhaṭṭikāvya-nandinī-Explore Bhattikavya with Kāraka dependency diagram\nVaijayantīkośa-Knowledge net\nNāmadhāturūpikā-Denominative verbs\nŚabdakautukam-Practice noun forms\nAnvayacitraṇam-tool Draw relations.",
      "link": "https://sambhasha.ksu.ac.in"
    },
    {
      "topic": "Lexical Database",
      "title": "https://cfilt.iitb.ac.in",
      "desc": "This webpage has been designed to provide a lexical database for Saṃskṛta. It is related to source materials like - Multilingual wordnets and ontologies and their linking, resolving word and attachment ambiguities, identifying correct parts of speech, named entities and non-recursive noun phrases for Marathi and Hindi, Indian language query to English and Hindi Retrieval,  automatic translation involving Marathi, Hindi and English, testing if a piece text (hypothesis) is inferable from another (text), detecting polarity-positive/negative/neutral- of a given document, especially reviews, studying cognitive aspects of language processing and understanding using eye-tracking. All these are processed with help of CFILT - Computation for Indian Language Technology that primarily focuses on deep semantics and multilinguality that played a pivotal role in these activities by laying stress on semantics has led to research in the above mentioned areas.",
      "link": "https://cfilt.iitb.ac.in"
    },
    {
      "topic": "The Sanskrit Heritage Site",
      "title": "https://sanskrit.inria.fr",
      "desc": "The Sanskrit Heritage Site provides various services for the computational treatment for Sanskrit like –\nDictionary Access (with morphology generator), a rich encyclopedic content about Bhāratīya Culture and other phonological tools like parser and so on.",
      "link": "https://sanskrit.inria.fr"
    },
    {
      "topic": "Digital Corpus of Sanskrit",
      "title": "https://www.sanskrit-linguistics.org",
      "desc": "This forum is a sandhi-spilt corpus of Saṃskṛta texts with morphological and lexical analysis. It has been designed for text historical research in Saṃskṛta linguistics and philology wherein the users can search for words and their collocations in a corpus of more than 48 lakh manually tagged words in 6 lakh plus text lines.",
      "link": "https://www.sanskrit-linguistics.org"
    },
    {
      "topic": "Centre of Sanskrit Studies, Jawaharlal Nehru University (JNU)",
      "title": "https://sanskrit.jnu.ac.in",
      "desc": "The website hosts a wide range of tools and resources, including online lexical resources such as the Amarakośa, searchable corpora of classical texts like the Mahābhārata, Bhagavad Gītā, Āyurveda texts, Raghuvaṃśa, and selected Upaniṣads, as well as manuscript-related resources. It provides computational linguistics tools such as morphological analyzers, sandhi splitters and generators, subanta and tiṅanta analyzers, POS tagging utilities, and other Pāṇinīyan grammar–based language-processing tools. In addition, the site includes annotated corpora, research datasets, e-learning and multimedia resources, and information on ongoing research projects, workshops, and academic initiatives, making it a key platform for researchers, students, and practitioners working in Saṃskṛta studies, digital humanities, and Indic language computing.",
      "link": "https://sanskrit.jnu.ac.in"
    },
    {
      "topic": "The Sanskrit Library – Tools and Resources",
      "title": "https://www.sanskritlibrary.org",
      "desc": "This tools page aggregates a wide range of digital resources, including text viewers, parsers, analyzers, dictionaries, corpora, and encoding standards. It supports scholarly research, teaching, and computational analysis of Saṃskṛta through standardized digital formats and open-access tools.",
      "link": "https://www.sanskritlibrary.org"
    },
    {
      "topic": "Computational Sanskrit Tools – IIT Kanpur",
      "title": "https://sanskrit.iitk.ac.in",
      "desc": "This website hosts computational tools developed at IIT Kanpur for processing Saṃskṛta texts. It includes resources such as morphological analyzers, sandhi splitters, parsers, and related language-processing tools grounded in Pāṇinīyan grammar.",
      "link": "https://sanskrit.iitk.ac.in"
    },
    {
      "topic": "Sandarbha Sangraha",
      "title": "http://sandarbha.sangrah.org",
      "desc": "It provides tools for cross-referencing, contextual lookup, and thematic navigation across classical literature. The platform is particularly useful for researchers engaged in textual analysis, intertextual studies, and traditional śāstric research supported by digital methods.",
      "link": "http://sandarbha.sangrah.org"
    },
    {
      "topic": "Sanskrit Tools",
      "title": "http://sanskrit.segal.net.br/en/index",
      "desc": "This website provides Sanskrit learning tools, including grammatical tables for noun declensions and a Sanskrit-English dictionary based on Monier-Williams lexicon resources.",
      "link": "http://sanskrit.segal.net.br/en/index"
    },
    {
      "topic": "UniLipi",
      "title": "https://ihdia.iiit.ac.in/unilipi/",
      "desc": "A Unified Multi-Script OCR for Historical Indic Manuscripts. It is a single OCR foundation model trained jointly across 13 Indic scripts. UniLipi currently processes manuscripts written in: Devanagari, Sharada, Modi, Gurmukhi, Jaini, Bengali, Odia, Grantha, Telugu, Malayalam, Kannada, Newar, and Siddham. More scripts in the pipeline. Beyond historical manuscripts, UniLipi also transfers to contemporary Indic handwriting. This project is developed at IIIT Hyderabad as part of LekhyaAI.",
      "link": "https://ihdia.iiit.ac.in/unilipi/"
    }
  ],
  "C 3 - AI Tools and Links": [
    {
      "topic": "1. AI Tools",
      "title": "1. AI Tools",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Shaabdabodha",
      "title": "https://www.shaabdabodha.app/",
      "desc": "Provides śloka analysis, sandhi, samāsa, kāraka, anvaya, chandas, Aṣṭādhyāyī references, dhātu information, translation and conversation tools. This appears to be the most comprehensive and promising tool in the list.",
      "link": "https://www.shaabdabodha.app/"
    },
    {
      "topic": "DakshGPT",
      "title": "https://www.yeschat.ai/gpts-9t55QeGbLGc-DakshGPT",
      "desc": "Intended for Sanskrit translation, grammar, vocabulary, literature and cultural questions. The listing is working.",
      "link": "https://www.yeschat.ai/gpts-9t55QeGbLGc-DakshGPT"
    },
    {
      "topic": "Sanskrit Chat",
      "title": "https://sanskrit-chat.vercel.app/",
      "desc": "Claims to provide English/Hinglish-to-Sanskrit translation, conversation rooms, an AI study mentor, flashcards and quizzes. The landing page is working.",
      "link": "https://sanskrit-chat.vercel.app/"
    },
    {
      "topic": "Sanskrit Tutor for Hindi Speakers – ChatGPT",
      "title": "https://chatgpt.com/g/g-67687b5c00248191b63c4dbbb72ccb51-sanskrit-tutor-for-those-who-know-hindi",
      "desc": "Intended to teach Sanskrit through Hindi. The link reaches ChatGPT, but the specialised tutor requires login and could not be independently evaluated.",
      "link": "https://chatgpt.com/g/g-67687b5c00248191b63c4dbbb72ccb51-sanskrit-tutor-for-those-who-know-hindi"
    },
    {
      "topic": "AIKosh",
      "title": "https://aikosh.indiaai.gov.in/home",
      "desc": "Repository of India-specific datasets, AI models, and digital resources for research and development.",
      "link": "https://aikosh.indiaai.gov.in/home"
    },
    {
      "topic": "Vāgbodhinī",
      "title": "https://prathosh.in/vagbodhini/",
      "desc": "A vṛtta (metre) aware Sanskrit chant tutor — hear the correct chant of any śloka, then chant along and get instant per-syllable feedback.",
      "link": "https://prathosh.in/vagbodhini/"
    },
    {
      "topic": "Vāgdhenu",
      "title": "https://prathosh.in/vagdhenu/",
      "desc": "A vṛtta (meter) aware śloka-to-chant text-to-speech system for Sanskrit.",
      "link": "https://prathosh.in/vagdhenu/"
    },
    {
      "topic": "सुश्रोता",
      "title": "https://prathosh.in/sushrotaa/",
      "desc": "Speech-to-text engine for traditional Sanskrit",
      "link": "https://prathosh.in/sushrotaa/"
    },
    {
      "topic": "Shabd AI",
      "title": "https://shabdai.com/",
      "desc": "A commercial translation and localisation service covering text, voice and video in more than 22 Indian languages.",
      "link": "https://shabdai.com/"
    },
    {
      "topic": "Chitralekha – AIKosh",
      "title": "https://aikosh.indiaai.gov.in/home/toolkit/details/17",
      "desc": "An open-source video-transcreation platform providing transcription, translation, transliteration and voice-over support for Indic languages.",
      "link": "https://aikosh.indiaai.gov.in/home/toolkit/details/17"
    },
    {
      "topic": "Chitralekha – AIKosh",
      "title": "https://github.com/AI4Bharat/Chitralekha",
      "desc": "An open-source video-transcreation platform providing transcription, translation, transliteration and voice-over support for Indic languages.",
      "link": "https://github.com/AI4Bharat/Chitralekha"
    },
    {
      "topic": "Revid AI – Stotra",
      "title": "https://www.revid.ai/category/stotra",
      "desc": "Revid is a general AI video-creation platform. The Stotra link appears to be a category or gallery of devotional AI-generated videos rather than a dedicated Sanskrit tool.",
      "link": "https://www.revid.ai/category/stotra"
    },
    {
      "topic": "Vedanthajignasa",
      "title": "https://www.vedanthajignasa.in/",
      "desc": "",
      "link": "https://www.vedanthajignasa.in/"
    },
    {
      "topic": "Tattvajignasa",
      "title": "https://www.tattvajignasa.in/",
      "desc": "",
      "link": "https://www.tattvajignasa.in/"
    },
    {
      "topic": "DharmaJignasa",
      "title": "https://www.dharmajignasa.in/",
      "desc": "",
      "link": "https://www.dharmajignasa.in/"
    },
    {
      "topic": "NETSanskrit",
      "title": "https://netsanskrit.app/",
      "desc": "",
      "link": "https://netsanskrit.app/"
    },
    {
      "topic": "Yesvedānta",
      "title": "https://www.yesvedanta.com/search/",
      "desc": "Vedānta-focused AI chatbot trained on svāmī Paramārthananda’s and svāmī Dayānanda's teachings.",
      "link": "https://www.yesvedanta.com/search/"
    },
    {
      "topic": "Yesvedānta",
      "title": "https://www.yesvedanta.com/swami-paramarthananda/",
      "desc": "Vedānta-focused AI chatbot trained on svāmī Paramārthananda’s and svāmī Dayānanda's teachings.",
      "link": "https://www.yesvedanta.com/swami-paramarthananda/"
    },
    {
      "topic": "Yesvedānta",
      "title": "https://www.yesvedanta.com/dayananda/",
      "desc": "Vedānta-focused AI chatbot trained on svāmī Paramārthananda’s and svāmī Dayānanda's teachings.",
      "link": "https://www.yesvedanta.com/dayananda/"
    },
    {
      "topic": "SivaGPT",
      "title": "https://www.siva.sh/sivagpt",
      "desc": "AI responses based on scriptural sources.",
      "link": "https://www.siva.sh/sivagpt"
    },
    {
      "topic": "2. Research and Reading",
      "title": "2. Research and Reading",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Revolutionizing Sanskrit Research: In-depth Applications of AI Tools in Indological Studies",
      "title": "https://www.allstudyjournal.com/article/1577/7-7-22-481.pdf",
      "desc": "A short introductory article explaining possible applications and limitations of AI in Sanskrit research.",
      "link": "https://www.allstudyjournal.com/article/1577/7-7-22-481.pdf"
    },
    {
      "topic": "Shabdabodha-LLM",
      "title": "https://www.researchgate.net/publication/407141993_SHABDABODHA-LLM_Automatic_Sentence-Level_Sabdabodha_Generation_Using_Navya-Nyaya_Prakarata-Visesyata_Relations_with_LLM",
      "desc": "A June 2026 research presentation by Tapas Khanra, Radhe Shyam Salopanthula and Malhar Kulkarni. It explores automatic sentence-level śābdabodha generation using Navya-Nyāya relations and fine-tuned language models.",
      "link": "https://www.researchgate.net/publication/407141993_SHABDABODHA-LLM_Automatic_Sentence-Level_Sabdabodha_Generation_Using_Navya-Nyaya_Prakarata-Visesyata_Relations_with_LLM"
    },
    {
      "topic": "3. Topic Exploration & Literature Review",
      "title": "This stage focuses on discovering existing research, understanding the knowledge landscape, and identifying gaps.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Tools & Links:",
      "title": "https://elicit.com/",
      "desc": "AI-assisted literature review tool for finding relevant papers, extracting key claims, methods, and conclusions.",
      "link": "https://elicit.com/"
    },
    {
      "topic": "Tools & Links:",
      "title": "https://www.connectedpapers.com/",
      "desc": "Visual graph-based exploration of related research papers to understand how studies are interconnected.",
      "link": "https://www.connectedpapers.com/"
    },
    {
      "topic": "Tools & Links:",
      "title": "https://www.scispace.com/",
      "desc": "Ask questions directly to extant literature, explore summaries, and build visual explanations from research papers.",
      "link": "https://www.scispace.com/"
    },
    {
      "topic": "Tools & Links:",
      "title": "https://gemini.google.com/",
      "desc": "Google Scholar – Citation discovery and academic reference tracking. And also useful for summarizing research articles and also extracting insights from YouTube lectures and academic videos.",
      "link": "https://gemini.google.com/"
    },
    {
      "topic": "4. Knowledge Gathering from Multimedia Sources",
      "title": "This step integrates non-textual scholarly content such as lectures, talks, and discussions.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Tools & Links:",
      "title": "YouTube Academic Content – Learning from lectures, workshops, and seminars.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Tools & Links:",
      "title": "Gemini AI – Summarization and analysis of YouTube videos and transcripts.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Tools & Links:",
      "title": "https://notebooklm.google.com/",
      "desc": "Analyze defined sources, generate summaries, mind maps, and audio/video overviews from curated material.",
      "link": "https://notebooklm.google.com/"
    },
    {
      "topic": "5. Analysis, Visualization & Knowledge Structuring",
      "title": "This step helps in interpreting data and organizing insights visually.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Tools & Links:",
      "title": "Gemini → Google Sheets → Analysis",
      "desc": "Workflow for tabulation, basic analytics, and trend identification.",
      "link": ""
    },
    {
      "topic": "Tools & Links:",
      "title": "NotebookLM",
      "desc": "Concept mapping, source-grounded analysis, and structured note synthesis.",
      "link": ""
    },
    {
      "topic": "Tools & Links:",
      "title": "Flowcharts & Graphs",
      "desc": "Visual representation of arguments, processes, and frameworks.",
      "link": ""
    },
    {
      "topic": "6. Drafting the Research Paper",
      "title": "This phase focuses on converting structured knowledge into academic writing.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Activities & Tools:",
      "title": "Draft generation using AI assistants",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Activities & Tools:",
      "title": "Direct LaTeX formatting for journal-ready manuscripts",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Activities & Tools:",
      "title": "Reference Management -",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Activities & Tools:",
      "title": "https://www.mendeley.com/",
      "desc": "Multiple citation styles supported",
      "link": "https://www.mendeley.com/"
    },
    {
      "topic": "Activities & Tools:",
      "title": "https://www.zotero.org/",
      "desc": "Multiple citation styles supported",
      "link": "https://www.zotero.org/"
    },
    {
      "topic": "7. Writing Support & Refinement",
      "title": "This stage improves clarity, coherence, and academic tone by - \nExpanding, shortening, and rephrasing content.\nImproving language flow and argument clarity",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Tools & Links:",
      "title": "https://quillbot.com/ai-content-detector",
      "desc": "To check AI-generated content and maintain academic integrity",
      "link": "https://quillbot.com/ai-content-detector"
    },
    {
      "topic": "8. Accessibility Tools (Speech & Audio)",
      "title": "These tools support inclusive research workflows and multilingual engagement.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Tools & Links:",
      "title": "https://vyoma-samskritam-stt.streamlit.app/",
      "desc": "Speech-to-Text (STT) – Vyoma Sanskrit STT",
      "link": "https://vyoma-samskritam-stt.streamlit.app/"
    },
    {
      "topic": "Tools & Links:",
      "title": "https://yourvoic.com/",
      "desc": "Text-to-Speech (TTS) – YourVoic (Sanskrit)",
      "link": "https://yourvoic.com/"
    },
    {
      "topic": "Vāgbodhinī",
      "title": "https://prathosh.in/vagbodhini/",
      "desc": "A vṛtta (metre) aware Sanskrit chant tutor — hear the correct chant of any śloka, then chant along and get instant per-syllable feedback.",
      "link": "https://prathosh.in/vagbodhini/"
    },
    {
      "topic": "Vāgdhenu",
      "title": "https://prathosh.in/vagdhenu/",
      "desc": "A vṛtta (meter) aware śloka-to-chant text-to-speech system for Sanskrit.",
      "link": "https://prathosh.in/vagdhenu/"
    },
    {
      "topic": "सुश्रोता",
      "title": "https://prathosh.in/sushrotaa/",
      "desc": "Speech-to-text engine for traditional Sanskrit",
      "link": "https://prathosh.in/sushrotaa/"
    },
    {
      "topic": "9. Presentation, Posters & Visual Communication",
      "title": "This stage focuses on disseminating research effectively.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Tools & Links:",
      "title": "https://app.napkin.ai/",
      "desc": "To Create visually appealing presentations from text -",
      "link": "https://app.napkin.ai/"
    },
    {
      "topic": "Tools & Links:",
      "title": "https://www.canva.com/",
      "desc": "To prepare Posters, slides, infographics, and academic visuals -",
      "link": "https://www.canva.com/"
    },
    {
      "topic": "Tools & Links:",
      "title": "https://www.figma.com/",
      "desc": "For Advanced UI/UX-based academic and research visuals -",
      "link": "https://www.figma.com/"
    },
    {
      "topic": "10. Ethical Awareness & Limitations of AI",
      "title": "This stage emphasizes responsible and critical use of AI in research.",
      "desc": "Demonstrates risks of spurious or misleading AI-generated content",
      "link": ""
    },
    {
      "topic": "11. Final Communication & Dissemination",
      "title": "Once the research is complete, results must be communicated clearly.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "Activities:",
      "title": "Email drafting and academic correspondence.\nResearch summaries and outreach messages.\nSharing presentations, posters, and papers",
      "desc": "",
      "link": ""
    },
    {
      "topic": "General Cautions while using the Sanskrit–AI tools:",
      "title": "1. AI-generated grammar, translation, interpretation and textual attribution should be checked by a Sanskrit scholar.\n2. AI should not be treated as an authority on śāstra, mantra, ritual practice or philosophical interpretation.\n3. Confidential manuscripts, unpublished research and personal information should not be uploaded without reviewing the platform’s privacy policy.\n4. Generated audio should not be relied upon for Vedic svara or traditional recitation unless verified by an appropriately trained scholar.\n5. Copyright and source attribution must be checked before publishing generated translations, images, audio or video.\n6. Some of the websites themselves warn that AI responses—particularly verse attribution, authorship and rare references—may be inaccurate. Expert verification is necessary.\n7. Sometimes, the developer, source material, evaluation method and Sanskrit accuracy are not clearly documented. It may be used experimentally, but its answers should not be treated as authoritative.\n8. Generated Sanskrit, pronunciation, deity imagery and religious narratives may be incorrect or inappropriate. They should be regarded only as an auxiliary content-creation tools.\n9. Research papers may just give a broad overview, not a rigorous evaluation of individual tools.",
      "desc": "",
      "link": ""
    }
  ],
  "C 4 - E Learning": [
    {
      "topic": "Vyoma",
      "title": "https://www.sanskritfromhome.org",
      "desc": "",
      "link": "https://www.sanskritfromhome.org"
    },
    {
      "topic": "Central Sanskrit University",
      "title": "http://www.sanskrit.nic.in/sanskrit_language_teaching.php",
      "desc": "",
      "link": "http://www.sanskrit.nic.in/sanskrit_language_teaching.php"
    },
    {
      "topic": "Central Sanskrit University",
      "title": "http://www.sanskrit.nic.in/shastra_shikshan.php",
      "desc": "",
      "link": "http://www.sanskrit.nic.in/shastra_shikshan.php"
    },
    {
      "topic": "Sanskrit Promotion Foundation",
      "title": "https://www.samskrittutorial.in",
      "desc": "",
      "link": "https://www.samskrittutorial.in"
    },
    {
      "topic": "Sanskrit Promotion Foundation",
      "title": "https://learnsanskrit.org",
      "desc": "",
      "link": "https://learnsanskrit.org"
    },
    {
      "topic": "Sanskrit Promotion Foundation",
      "title": "https://learnsanskritonline.com",
      "desc": "",
      "link": "https://learnsanskritonline.com"
    },
    {
      "topic": "Open Pathashala",
      "title": "https://openpathshala.com",
      "desc": "",
      "link": "https://openpathshala.com"
    },
    {
      "topic": "Indic Academy",
      "title": "https://indica.courses",
      "desc": "",
      "link": "https://indica.courses"
    },
    {
      "topic": "Advaita Academy",
      "title": "https://www.academy-advaita.com/en/",
      "desc": "",
      "link": "https://www.academy-advaita.com/en/"
    },
    {
      "topic": "Indica Yoga",
      "title": "https://www.indicayoga.com/",
      "desc": "",
      "link": "https://www.indicayoga.com/"
    },
    {
      "topic": "Vaidic Gurukulam",
      "title": "https://www.vaidikgurukul.in/",
      "desc": "",
      "link": "https://www.vaidikgurukul.in/"
    },
    {
      "topic": "Shaale.com – free and paid lessons in Traditional arts & literature",
      "title": "https://www.shaale.com/",
      "desc": "",
      "link": "https://www.shaale.com/"
    },
    {
      "topic": "Bhandarkar Oriental Research Institute",
      "title": "https://bori.ac.in/courses/",
      "desc": "",
      "link": "https://bori.ac.in/courses/"
    },
    {
      "topic": "Centre for Indic Studies",
      "title": "https://cisindus.org",
      "desc": "",
      "link": "https://cisindus.org"
    },
    {
      "topic": "Pushpa Dixit Courses",
      "title": "https://pushpadikshit.in",
      "desc": "",
      "link": "https://pushpadikshit.in"
    },
    {
      "topic": "Other Platforms",
      "title": "http://www.chinmayamission.com/what-we-do/courses/postal-e-vedanta-courses/easy-sanskrit-level-1/",
      "desc": "",
      "link": "http://www.chinmayamission.com/what-we-do/courses/postal-e-vedanta-courses/easy-sanskrit-level-1/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://sanskrit.today",
      "desc": "",
      "link": "https://sanskrit.today"
    },
    {
      "topic": "Other Platforms",
      "title": "http://www.acharya.gen.in:8080/sanskrit/lessons.php",
      "desc": "",
      "link": "http://www.acharya.gen.in:8080/sanskrit/lessons.php"
    },
    {
      "topic": "Other Platforms",
      "title": "https://www.sanskritmaitri.com",
      "desc": "",
      "link": "https://www.sanskritmaitri.com"
    },
    {
      "topic": "Other Platforms",
      "title": "https://classes.multibhashi.com/courses/live-sanskrit-classes-online",
      "desc": "",
      "link": "https://classes.multibhashi.com/courses/live-sanskrit-classes-online"
    },
    {
      "topic": "Other Platforms",
      "title": "https://sanskritabhyas.in/",
      "desc": "",
      "link": "https://sanskritabhyas.in/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://bala.sambhasha.ksu.ac.in/",
      "desc": "",
      "link": "https://bala.sambhasha.ksu.ac.in/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://ashtadhyayi.com/",
      "desc": "",
      "link": "https://ashtadhyayi.com/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://choomantra.com/samskrutam/",
      "desc": "",
      "link": "https://choomantra.com/samskrutam/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://zat.am/index24.html",
      "desc": "",
      "link": "https://zat.am/index24.html"
    },
    {
      "topic": "Other Platforms",
      "title": "https://sanskrit.dev/krida",
      "desc": "",
      "link": "https://sanskrit.dev/krida"
    },
    {
      "topic": "Other Platforms",
      "title": "https://samskritifoundation.org/",
      "desc": "",
      "link": "https://samskritifoundation.org/"
    },
    {
      "topic": "Other Platforms",
      "title": "http://www.acharya.gen.in:8080/",
      "desc": "",
      "link": "http://www.acharya.gen.in:8080/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://www.learnsanskrit.org/",
      "desc": "",
      "link": "https://www.learnsanskrit.org/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://chinfo.org/",
      "desc": "",
      "link": "https://chinfo.org/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://www.samskrittutorial.in/",
      "desc": "",
      "link": "https://www.samskrittutorial.in/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://www.chitrapurmath.net/",
      "desc": "",
      "link": "https://www.chitrapurmath.net/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://ubcsanskrit.ca/",
      "desc": "",
      "link": "https://ubcsanskrit.ca/"
    },
    {
      "topic": "Other Platforms",
      "title": "http://www.danam.co.uk/",
      "desc": "",
      "link": "http://www.danam.co.uk/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://www.bhishmaindics.org",
      "desc": "Bhishma School of Indic Studies",
      "link": "https://www.bhishmaindics.org"
    },
    {
      "topic": "Other Platforms",
      "title": "https://mayapurinstitute.org/course",
      "desc": "ISKCON – Mayapur Institute",
      "link": "https://mayapurinstitute.org/course"
    },
    {
      "topic": "Other Platforms",
      "title": "https://research.baps.org/education/courses/listing/",
      "desc": "BAPS Swaminarayan Research",
      "link": "https://research.baps.org/education/courses/listing/"
    },
    {
      "topic": "Other Platforms",
      "title": "https://www.sanskritlearners.club/",
      "desc": "",
      "link": "https://www.sanskritlearners.club/"
    }
  ],
  "C 5 - Youtube Channel Based Learning": [
    {
      "topic": "Vyoma",
      "title": "https://www.youtube.com/channel/UCp5mvCwXR-drTRyzNUUjdZg",
      "desc": "",
      "link": "https://www.youtube.com/channel/UCp5mvCwXR-drTRyzNUUjdZg"
    },
    {
      "topic": "Indic Academy",
      "title": "https://www.youtube.com/hashtag/indicacourses",
      "desc": "",
      "link": "https://www.youtube.com/hashtag/indicacourses"
    },
    {
      "topic": "Indica Yoga",
      "title": "https://www.youtube.com/@IndicaYoga",
      "desc": "",
      "link": "https://www.youtube.com/@IndicaYoga"
    },
    {
      "topic": "Open Pathashala",
      "title": "https://www.youtube.com/user/OpenPathshala",
      "desc": "",
      "link": "https://www.youtube.com/user/OpenPathshala"
    },
    {
      "topic": "Advaita Academy",
      "title": "https://www.youtube.com/@advaitapublications",
      "desc": "",
      "link": "https://www.youtube.com/@advaitapublications"
    },
    {
      "topic": "Geeta Govinda Samskruta Sangha",
      "title": "https://www.youtube.com/@samskrit-ggss",
      "desc": "",
      "link": "https://www.youtube.com/@samskrit-ggss"
    },
    {
      "topic": "Samskrita Bharati",
      "title": "https://www.youtube.com/@SamskritBharati",
      "desc": "",
      "link": "https://www.youtube.com/@SamskritBharati"
    },
    {
      "topic": "Dharmadhenu",
      "title": "https://www.youtube.com/@Dharmadhenu",
      "desc": "",
      "link": "https://www.youtube.com/@Dharmadhenu"
    },
    {
      "topic": "The Sanskrit Channel",
      "title": "https://www.youtube.com/c/TheSanskritChannel",
      "desc": "",
      "link": "https://www.youtube.com/c/TheSanskritChannel"
    },
    {
      "topic": "Chinmaya Vishwavidyapeeth, especially OLA series",
      "title": "https://www.youtube.com/watch?v=3H16y-XfMMc&list=PLbQHD8oHpmE15FcG2rPWejiQnGL0TC_m2",
      "desc": "",
      "link": "https://www.youtube.com/watch?v=3H16y-XfMMc&list=PLbQHD8oHpmE15FcG2rPWejiQnGL0TC_m2"
    },
    {
      "topic": "Shaale.com – free and paid lessons in Traditional arts & literature",
      "title": "https://www.youtube.com/@shaaledotcom/featured",
      "desc": "",
      "link": "https://www.youtube.com/@shaaledotcom/featured"
    },
    {
      "topic": "Vaidic Gurukulam",
      "title": "https://www.youtube.com/@vaidikgurukulonline",
      "desc": "",
      "link": "https://www.youtube.com/@vaidikgurukulonline"
    },
    {
      "topic": "NPTEL IIT Khargapur Course - Introduction to Basic Spoken Sanskrit by Prof Anuradha Choudry",
      "title": "https://www.youtube.com/watch?v=wnHNokBn22g",
      "desc": "",
      "link": "https://www.youtube.com/watch?v=wnHNokBn22g"
    }
  ],
  "C 6 - Blogs": [
    {
      "topic": "",
      "title": "https://sanskritlinks.blogspot.com/",
      "desc": "",
      "link": "https://sanskritlinks.blogspot.com/"
    },
    {
      "topic": "",
      "title": "https://hariprasadvarma.substack.com/",
      "desc": "",
      "link": "https://hariprasadvarma.substack.com/"
    },
    {
      "topic": "",
      "title": "https://www.esamskriti.com/default.aspx",
      "desc": "",
      "link": "https://www.esamskriti.com/default.aspx"
    },
    {
      "topic": "",
      "title": "https://jayasreesaranathan.blogspot.com/",
      "desc": "",
      "link": "https://jayasreesaranathan.blogspot.com/"
    }
  ],
  "C 7 - Channels and Social Media": [
    {
      "topic": "Facebook",
      "title": "http://facebook.com/prachyam",
      "desc": "",
      "link": "https://facebook.com/prachyam"
    },
    {
      "topic": "Facebook",
      "title": "http://facebook.com/sankritpeeyoosham",
      "desc": "",
      "link": "https://facebook.com/sankritpeeyoosham"
    },
    {
      "topic": "Facebook",
      "title": "http://facebook.com/profile.php?id=100008151318722",
      "desc": "",
      "link": "https://facebook.com/profile.php?id=100008151318722"
    },
    {
      "topic": "Facebook",
      "title": "http://facebook.com/thesanskritchannel",
      "desc": "",
      "link": "https://facebook.com/thesanskritchannel"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/CIFKochi/",
      "desc": "",
      "link": "https://www.facebook.com/CIFKochi/"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/sanskritresearchinstitute",
      "desc": "",
      "link": "https://www.facebook.com/sanskritresearchinstitute"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/sanskrit1001/",
      "desc": "",
      "link": "https://www.facebook.com/sanskrit1001/"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/sanskrithk/",
      "desc": "",
      "link": "https://www.facebook.com/sanskrithk/"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/PracticalSanskrit/",
      "desc": "",
      "link": "https://www.facebook.com/PracticalSanskrit/"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/gaieasanskrit/",
      "desc": "",
      "link": "https://www.facebook.com/gaieasanskrit/"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/mdssanskritcollege/",
      "desc": "",
      "link": "https://www.facebook.com/mdssanskritcollege/"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/people/Sanskrit-and-Philosophy-Study-Group/100064625622016/#",
      "desc": "",
      "link": "https://www.facebook.com/people/Sanskrit-and-Philosophy-Study-Group/100064625622016/#"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/sanskritforkids/",
      "desc": "",
      "link": "https://www.facebook.com/sanskritforkids/"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/NamasteJnana/",
      "desc": "",
      "link": "https://www.facebook.com/NamasteJnana/"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/resanskrit/",
      "desc": "",
      "link": "https://www.facebook.com/resanskrit/"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/openpathshala",
      "desc": "",
      "link": "https://www.facebook.com/openpathshala"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/samskrittutorials",
      "desc": "",
      "link": "https://www.facebook.com/samskrittutorials"
    },
    {
      "topic": "Facebook",
      "title": "https://www.facebook.com/SanskritKaUday",
      "desc": "",
      "link": "https://www.facebook.com/SanskritKaUday"
    },
    {
      "topic": "YouTube",
      "title": "https://youtube.com/@thevedantachannel",
      "desc": "",
      "link": "https://youtube.com/@thevedantachannel?si=Kat8TVPm5sf3gWDc"
    },
    {
      "topic": "YouTube",
      "title": "https://youtube.com/@samskritbharati",
      "desc": "",
      "link": "https://youtube.com/@samskritbharati?si=fnilwHB4QfBZ1UA"
    },
    {
      "topic": "YouTube",
      "title": "https://youtube.com/@thesanskritchannel",
      "desc": "",
      "link": "https://youtube.com/@thesanskritchannel?si=lZZtFzp2JTGHv9Im"
    },
    {
      "topic": "YouTube",
      "title": "https://youtube.com/@prachyam",
      "desc": "",
      "link": "https://youtube.com/@prachyam?si=5E8SRxfiHIwui9mI"
    },
    {
      "topic": "YouTube",
      "title": "https://youtube.com/@dr.avdhesh_vidyalankar",
      "desc": "",
      "link": "https://youtube.com/@dr.avdhesh_vidyalankar?si=iA_GAnE9Bj3xOG10"
    },
    {
      "topic": "YouTube",
      "title": "https://youtube.com/@vevishosam",
      "desc": "",
      "link": "https://youtube.com/@vevishosam?si=C7anhggaSnPZeVDN"
    },
    {
      "topic": "YouTube",
      "title": "https://youtube.com/@projectshivoham",
      "desc": "",
      "link": "https://youtube.com/@projectshivoham?si=n3btgN7LlAXjO6zR"
    },
    {
      "topic": "YouTube",
      "title": "https://www.youtube.com/user/ChinfoChannel",
      "desc": "",
      "link": "https://www.youtube.com/user/ChinfoChannel"
    },
    {
      "topic": "YouTube",
      "title": "https://www.youtube.com/channel/UCX7OXni4F1oPV15DSeCe3FA",
      "desc": "",
      "link": "https://www.youtube.com/channel/UCX7OXni4F1oPV15DSeCe3FA"
    },
    {
      "topic": "YouTube",
      "title": "https://www.youtube.com/@resanskrit_",
      "desc": "",
      "link": "https://www.youtube.com/@resanskrit_"
    },
    {
      "topic": "YouTube",
      "title": "https://www.youtube.com/c/SamskritTutorials",
      "desc": "",
      "link": "https://www.youtube.com/c/SamskritTutorials"
    },
    {
      "topic": "YouTube",
      "title": "https://www.youtube.com/@SanskritKaUday",
      "desc": "",
      "link": "https://www.youtube.com/@SanskritKaUday"
    },
    {
      "topic": "YouTube",
      "title": "https://www.youtube.com/@authoramish",
      "desc": "",
      "link": "https://www.youtube.com/@authoramish"
    },
    {
      "topic": "YouTube",
      "title": "https://www.youtube.com/@gipaliveevents",
      "desc": "",
      "link": "https://www.youtube.com/@gipaliveevents"
    },
    {
      "topic": "YouTube",
      "title": "https://www.youtube.com/@sanskritlearnersclub/featured",
      "desc": "",
      "link": "https://www.youtube.com/@sanskritlearnersclub/featured"
    },
    {
      "topic": "YouTube",
      "title": "https://www.youtube.com/@parankushacharinstituteofvedic/playlists",
      "desc": "",
      "link": "https://www.youtube.com/@parankushacharinstituteofvedic/playlists"
    },
    {
      "topic": "Instagram",
      "title": "https://www.instagram.com/thesanskritchannel/",
      "desc": "",
      "link": "https://www.instagram.com/thesanskritchannel/"
    },
    {
      "topic": "Instagram",
      "title": "http://instagram.com/samskritbharati",
      "desc": "",
      "link": "https://instagram.com/samskritbharati"
    },
    {
      "topic": "Instagram",
      "title": "http://instagram.com/prachyam7",
      "desc": "",
      "link": "https://instagram.com/prachyam7"
    },
    {
      "topic": "Instagram",
      "title": "https://www.instagram.com/vedavijnanagurukulam/",
      "desc": "",
      "link": "https://www.instagram.com/vedavijnanagurukulam/?utm_source=ig_web_button_share_sheet"
    },
    {
      "topic": "Instagram",
      "title": "https://www.instagram.com/projectshivoham/",
      "desc": "",
      "link": "https://www.instagram.com/projectshivoham/?utm_source=ig_web_button_share_sheet"
    },
    {
      "topic": "Instagram",
      "title": "https://www.instagram.com/cif_official_",
      "desc": "",
      "link": "https://www.instagram.com/cif_official_"
    },
    {
      "topic": "Instagram",
      "title": "https://www.instagram.com/resanskrit/",
      "desc": "",
      "link": "https://www.instagram.com/resanskrit/"
    },
    {
      "topic": "Instagram",
      "title": "https://www.instagram.com/samskrittutorials/",
      "desc": "",
      "link": "https://www.instagram.com/samskrittutorials/"
    },
    {
      "topic": "Instagram",
      "title": "https://www.instagram.com/sanskritkauday_",
      "desc": "",
      "link": "https://www.instagram.com/sanskritkauday_"
    }
  ],
  "C 8 - Tips and Tricks": [
    {
      "topic": "",
      "title": "1. Choose the appropriate script and transliteration",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Use all 3 input methods – devanāgarī, IAST, and general English to find varied results and choose the best amongst the same.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "2. Begin with standard and authoritative websites",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Start your research using well-established \"master\" or reference websites before moving to secondary or derivative sources.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "3. Use precise and infrequent keywords",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Prefer specific technical terms and apply selective or advanced search techniques to avoid generic or irrelevant results.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "4. Perform iterative searches",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Refine and repeat your searches by modifying keywords, scripts, and platforms to progressively improve accuracy and depth.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "5. Combine multiple repositories for completeness",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Use a combination of digital libraries and repositories to obtain a comprehensive and reliable picture; prioritize major or \"mother\" repositories wherever possible.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "6. Verify rigorously before concluding",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Do not finalize findings until they are fully confirmed; when possible, validate references by consulting a Guru or subject-matter scholar.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Other general tips and tricks",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "1. Use the \"related:\" search operator to find similar websites.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Enter related:chinmaya.org in the search bar to discover multiple websites associated with or similar to the Chinmaya network.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "2. Select the language and script strategically",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Choose Sanskrit or English based on the nature of the content you are searching for.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "3. Search basic texts (mūlam) in Devanagari",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "For original Sanskrit sources and primary texts, always search using Devanagari script.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "4. Search translations and explanations in English or IAST",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "For commentaries, translations, and secondary literature, use English keywords or IAST transliteration.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "5. Use advanced search options",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Click on the \"Advanced Search\" option to apply filters such as exact phrases, site-specific searches, or file types.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "6. Apply time filters to refine results",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "After performing a search, use the \"Tools\" option to limit results to a specific time period for recent or historical relevance.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "7. Combine multiple content types",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Use a mix of images, videos, news, and text-based results to gain broader context and deeper insight into the topic.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "8. Use exact phrases within quotation marks",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Place keywords inside inverted commas to search for an exact phrase, e.g., \"Chinmaya bhagavad-gītā\", to obtain precise and relevant results.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "9. Use plus, minus, and Boolean operators",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Force inclusion or exclusion of terms using + and –, or apply Boolean logic such as AND, OR, XOR, and NOT (where supported) to refine searches in academic databases.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "10. Search by document type",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Use file extensions like doc, pdf, or xls, or apply the command filetype:pdf, to locate specific types of documents.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "11. Restrict searches to specific websites",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Combine your search term with site:www.abc.org to find relevant content within a particular website or domain.",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "12. Use an asterisk (*) for unknown words",
      "desc": "",
      "link": ""
    },
    {
      "topic": "",
      "title": "Insert an asterisk in place of missing or uncertain words; the search engine may automatically fill in the gap and return relevant variations.",
      "desc": "",
      "link": ""
    }
  ],
  "C 9 - Miscellaneous": [
    {
      "topic": "IKS Related Articles",
      "title": "https://organiser.org/2026/04/26/349371/bharat/inclusion-of-indian-knowledge-systemiks-in-the-contemporary-curriculum-of-the-nation/",
      "desc": "These are magazines where there are many IKS related articles.",
      "link": "https://organiser.org/2026/04/26/349371/bharat/inclusion-of-indian-knowledge-systemiks-in-the-contemporary-curriculum-of-the-nation/?fbclid=IwdGRjcARcN75jbGNrBFw01mV4dG4DYWVtAjExAHNydGMGYXBwX2lkDDM1MDY4NTUzMTcyOAABHkC4FMYPsgks6umGIDwQ72CuaSXLn-n4GALQQAvPKJaRoyG3mUt4oKlRM8T1_aem_x09F3zM2EKi6HnF25VGjHQ"
    },
    {
      "topic": "IKS Related Articles",
      "title": "https://swarajyamag.com/ideas/how-ancient-india-predicted-rains-before-the-arrogance-of-modern-science",
      "desc": "These are magazines where there are many IKS related articles.",
      "link": "https://swarajyamag.com/ideas/how-ancient-india-predicted-rains-before-the-arrogance-of-modern-science"
    },
    {
      "topic": "IKS Related Articles",
      "title": "https://stephen-knapp.com/articles_to_read.htm",
      "desc": "These are magazines where there are many IKS related articles.",
      "link": "https://stephen-knapp.com/articles_to_read.htm"
    },
    {
      "topic": "IKS Related Articles",
      "title": "https://www.vedanet.com/knowledge-center/",
      "desc": "These are magazines where there are many IKS related articles.",
      "link": "https://www.vedanet.com/knowledge-center/"
    }
  ]
};
