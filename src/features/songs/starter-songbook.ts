// The starter songbook (BR-03.12): a list an admin can add to the band's Songbook in one step,
// from Settings or with `npm run db:seed:songs`. Compiled from the band's own jam and party lists
// (2026-12-13), cleaned so that every song appears once.
//
// This file is public with the rest of the project. It holds song names, public chord links, keys
// and playing notes only: no names of people, no private documents, no lyrics.
// A test checks every entry against the normal song rules and that no two entries are duplicates
// of each other by the Songbook's own duplicate rule.

export interface StarterSong {
  title: string;
  artist?: string;
  chordUrl?: string;
  /** e.g. `A`, `F#`, `Am`. */
  preferredKey?: string;
  tags?: string[];
  notes?: string;
}

const UG = 'https://tabs.ultimate-guitar.com/tab';

export const STARTER_SONGBOOK_NAME = 'Bollywood and pop jam list';

export const STARTER_SONGS: readonly StarterSong[] = [
  // ---- Party and performance list ----
  { title: 'Zara Sa', notes: 'Film: Jannat.' },
  {
    title: 'Deewangi Deewangi',
    artist: 'Shaan',
    chordUrl: `${UG}/shaan/deewangi-deewangi-chords-3413330`,
    preferredKey: 'A',
    notes: 'Film: Om Shanti Om. Played in A major.',
  },
  { title: 'Galla Gudiya' },
  { title: 'Hamma Hamma' },
  { title: 'Dus Bahane' },
  { title: 'Koi Kahe Kehta Rahe' },
  { title: 'Ek Pal Ka Jeena' },
  { title: 'Mundian Tu Bachke Rahi' },
  { title: 'Rang Udne Do', notes: 'Film: War.' },
  { title: 'Tamma Tamma' },
  { title: 'Subah Hone Na De' },
  { title: "Where's the Party Tonight" },
  { title: 'Dhan Te Nan' },
  { title: 'Jhoom Jhoom Jhoom Baba' },
  { title: 'Dhoom Again', notes: 'Film: Dhoom 2.' },
  {
    title: 'Madaari',
    artist: 'Clinton Cerejo',
    chordUrl: `${UG}/clinton-cerejo/madari-chords-1242129`,
  },
  { title: 'Pyaar Hota Kai Baar Hai' },
  { title: 'Daastaan Hai Yeh', notes: 'Film: Om Shanti Om.' },
  { title: 'O Mere Dil Ke Chain (GenZ Remake)', tags: ['remake'] },
  { title: 'Do Dil Mil Rahe Hain (GenZ Remake)', tags: ['remake'] },
  {
    title: 'Mere Mehboob Qayamat Hogi (Remake)',
    artist: 'Sanam',
    chordUrl: `${UG}/sanam/mere-mehboob-qayamat-hogi-chords-1769507`,
    tags: ['remake'],
  },
  {
    title: 'Emraan Hashmi Medley',
    chordUrl: `${UG}/misc-soundtrack/crook-tujhko-jo-paaya-chords-1759913`,
    tags: ['medley'],
    notes:
      'Medley, in order: Tujhko Jo Paaya, Pee Loon, Haal-e-Dil, Zara Sa, Tu Hi Meri Shab Hai, Kaho Na Kaho. ' +
      "The exact cut points are on the band's own cue sheet. The chords link is for the first song (film: Crook).",
  },
  { title: 'Dard-e-Disco' },
  { title: 'Tune Mujhe Pehchana Nahi' },
  { title: 'Hum Jo Chalne Lage' },
  { title: 'Suno Na Sangemarmar' },
  { title: 'Kehna Hi Kya' },
  { title: 'Pardesiya' },
  {
    title: 'Dus Bahane x O O Jaane Jaana x Ek Pal Ka Jeena',
    preferredKey: 'Am',
    tags: ['medley'],
    notes: 'Medley. Chords: Am, G, F, E.',
  },
  {
    title: 'Khairiyat x Gehra Hua',
    chordUrl: `${UG}/misc-soundtrack/chhichhore-khairiyat-chords-2818334`,
    preferredKey: 'Am',
    tags: ['medley'],
    notes:
      'Medley in Am, about 2:45. Khairiyat (the chords link; film: Chhichhore): start from the "Tumhari tasveer" section. ' +
      `Gehra Hua: use ${UG}/misc-soundtrack/dhurandhar-gehra-hua-chords-6051713 transposed +2, and play E major where it shows Em.`,
  },

  // ---- Jam list ----
  {
    title: 'Neki Ki Raah',
    artist: 'Arijit Singh',
    chordUrl:
      'https://musicguitarstation.blogspot.com/2018/02/guitar-chords-neki-ki-raah-by-arijit_9.html',
  },
  {
    title: 'Chattan',
    artist: 'Bridge Music',
    chordUrl: `${UG}/bridge-music/chattan-chords-3048949`,
    notes: `Another version: ${UG}/bridge-music/chattan-chords-3243602`,
  },
  {
    title: 'Sadda Haq',
    chordUrl: `${UG}/misc-soundtrack/rockstar-sadda-haq-chords-1108470`,
    notes: 'Film: Rockstar.',
  },
  {
    title: 'Nadaan Parindey',
    chordUrl: `${UG}/misc-soundtrack/rockstar-nadaan-parindey-chords-1110079`,
    notes: `Film: Rockstar. Another version: ${UG}/misc-soundtrack/rockstar-nadaan-parindey-chords-1901512`,
  },
  {
    title: 'Gerua',
    chordUrl: `${UG}/misc-soundtrack/dilwale-gerua-chords-1784246`,
    notes: 'Film: Dilwale.',
  },
  {
    title: 'You Are My Soniya',
    chordUrl: `${UG}/misc-soundtrack/kabhi-khushi-kabhie-gham-you-are-my-soniya-chords-2489976`,
    notes: 'Film: Kabhi Khushi Kabhie Gham.',
  },
  {
    title: 'Tera Saraafa',
    chordUrl: 'https://indianguitartabs.com/chords/threads/chords-kiya-kiya-welcome.36295/',
    notes: 'Film: Welcome. The chords site may be blocked on an office network.',
  },
  {
    title: 'Hoth Rasiley',
    preferredKey: 'F#',
    notes:
      'Film: Welcome. Main chords: F#, G#, D#m, B, C#. Passing chords: A#m, F#5. About 120 BPM (130 on party remixes).',
  },
  {
    title: 'Tum Jo Mil Gaye Ho',
    chordUrl: `${UG}/misc-soundtrack/hanste-zakhm-tum-jo-mil-gaye-ho-chords-2741292`,
    notes: 'Film: Hanste Zakhm.',
  },
  {
    title: 'Main Agar Kahoon',
    chordUrl: `${UG}/misc-soundtrack/om-shanti-om-main-agar-kahoon-chords-1937505`,
    notes: 'Film: Om Shanti Om.',
  },
  {
    title: 'Aankhon Mein Teri',
    artist: 'KK',
    chordUrl: `${UG}/misc-soundtrack/om-shanti-om-aankhon-mein-teri-chords-2282841`,
    notes: 'Film: Om Shanti Om.',
  },
  {
    title: 'Aahun Aahun',
    chordUrl: 'https://yoochords.blogspot.com/2018/01/aahun-aahun-love-aaj-kal-guitar-chords.html',
    notes:
      'Film: Love Aaj Kal. Another chords page (may be blocked on an office network): ' +
      'https://indianguitartabs.com/chords/threads/chords-of-aahun-aahun-love-aaj-kal.43574/',
  },
  {
    title: 'Yun Hi Chala Chal',
    chordUrl: `${UG}/misc-soundtrack/swades-yun-hi-chala-chal-chords-2951189`,
    notes: 'Film: Swades.',
  },
  {
    title:
      'Dilbar Mere x Suniye Kahiye x Ye Raatein Ye Mausam x Ye Jo Mohabbat Hai x Main Shayar To Nahin x Ae Kaash Ke Hum',
    chordUrl: `${UG}/misc-soundtrack/satte-pe-satta-dilbar-mere-chords-1775744`,
    tags: ['medley'],
    notes:
      'Medley; it comes back to Dilbar Mere after Ye Jo Mohabbat Hai. The chords link is for Dilbar Mere (film: Satte Pe Satta). ' +
      `Another version: ${UG}/misc-soundtrack/satte-pe-satta-dilbar-mere-chords-3391304`,
  },
  {
    title: 'Tu Hi Hai',
    chordUrl: `${UG}/misc-soundtrack/dear-zindagi-tu-hi-hai-chords-1960795`,
    notes: 'Film: Dear Zindagi.',
  },
  {
    title: 'Tum Ho Toh',
    chordUrl: `${UG}/misc-soundtrack/saiyaara-tum-ho-toh-chords-5905022`,
    notes: 'Film: Saiyaara.',
  },
  {
    title: 'Monta Re',
    chordUrl: `${UG}/misc-soundtrack/lootera-monta-re-chords-3976396`,
    notes: 'Film: Lootera.',
  },
  {
    title: 'Saadi Galli Aaja',
    artist: 'Ayushmann Khurrana',
    chordUrl: `${UG}/misc-soundtrack/nautanki-saala-saadi-galli-aaja-chords-1241493`,
    notes: 'Film: Nautanki Saala.',
  },
  {
    title: 'Haareya',
    artist: 'Arijit Singh',
    chordUrl: `${UG}/arijit-singh/haareya-chords-1979719`,
  },
  {
    title: 'Hairat',
    chordUrl: `${UG}/misc-soundtrack/anjaana-anjaani-hairat-chords-2755212`,
    notes: 'Film: Anjaana Anjaani.',
  },
  {
    title: 'Akhiyaan Gulaab',
    chordUrl: `${UG}/misc-soundtrack/teri-baaton-mein-aisa-uljha-jiya-akhiyan-gulab-chords-5148784`,
    notes:
      'Film: Teri Baaton Mein Aisa Uljha Jiya. Another version: ' +
      `${UG}/misc-soundtrack/teri-baaton-mein-aisa-uljha-jiya-akhiyaan-gulaab-chords-5162680`,
  },
  {
    title: 'Alfaaz',
    artist: 'Hamza Malik',
    chordUrl: `${UG}/hamza-malik/alfaaz-chords-6671279`,
  },
  {
    title: 'Bin Tere',
    chordUrl: `${UG}/misc-soundtrack/i-hate-luv-storys-bin-tere-chords-1489767`,
    notes: 'Film: I Hate Luv Storys.',
  },
  {
    title: 'A Sky Full of Stars',
    artist: 'Coldplay',
    chordUrl: `${UG}/coldplay/a-sky-full-of-stars-chords-1480593`,
  },
  {
    title: 'Viva la Vida',
    artist: 'Coldplay',
    chordUrl: `${UG}/coldplay/viva-la-vida-chords-675427`,
  },
  {
    title: 'Hymn for the Weekend',
    artist: 'Coldplay',
    chordUrl: `${UG}/coldplay/hymn-for-the-weekend-chords-1787495`,
  },
  {
    title: 'Something Just Like This',
    artist: 'The Chainsmokers',
    chordUrl: `${UG}/the-chainsmokers/something-just-like-this-chords-1952915`,
  },
  {
    title: 'Boulevard of Broken Dreams',
    artist: 'Green Day',
    chordUrl: `${UG}/green-day/boulevard-of-broken-dreams-chords-146744`,
  },
  {
    title: 'Labon Ko',
    chordUrl: `${UG}/misc-soundtrack/bhool-bhulaiyaa-labon-ko-chords-1127559`,
    notes: 'Film: Bhool Bhulaiyaa.',
  },
  {
    title: 'Dil De Diya Hai',
    chordUrl: `${UG}/misc-soundtrack/masti-dil-de-diya-hai-chords-1721156`,
    notes: 'Film: Masti.',
  },
  {
    title: 'Rimjhim Gire Sawan',
    chordUrl: `${UG}/misc-soundtrack/manzil-rimjhim-gire-sawan-chords-2716716`,
    notes: 'Film: Manzil.',
  },
  {
    title: 'Pani Da Rang',
    chordUrl: `${UG}/misc-soundtrack/vicky-donor-pani-da-rang-chords-1433051`,
    notes: 'Film: Vicky Donor.',
  },
  {
    title: 'Aye Khuda Mujhko Bataa',
    artist: 'Lucky Ali',
    chordUrl: `${UG}/lucky-ali/aye-khuda-chords-936195`,
  },
  {
    title: 'Give Me Some Sunshine',
    chordUrl: `${UG}/misc-soundtrack/3-idiots-give-me-some-sunshine-chords-909099`,
    notes: 'Film: 3 Idiots.',
  },
  {
    title: 'Roobaroo',
    artist: 'A. R. Rahman',
    chordUrl: `${UG}/a-r-rahman/roobaroo-chords-1112338`,
  },
];
