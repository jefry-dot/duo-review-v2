export interface RussianLetter {
  char: string;
  sound: string;
  ex: string;
  say: string;
  tip: string;
}

export interface CurriculumWord {
  word: string;
  meaning: string;
  ipa: string;
  example: string;
  exampleTranslation: string;
  notes: string;
}

export interface CurriculumModule {
  id: string;
  num: string;
  category?: string;
  title: string;
  desc: string;
  letters: RussianLetter[];
  words: CurriculumWord[];
}

export const RUSSIAN_STEPS: CurriculumModule[] = [
  {
    id: 'ru_step_1',
    num: 'Tahap 1',
    category: 'Alfabet Cyrillic',
    title: '5 Huruf Teman Sejati (Mirip Latin)',
    desc: 'Mulai dari yang paling gampang! 5 huruf Rusia ini bentuk dan bunyinya mirip huruf Latin Indonesia. Ketuk kotak huruf untuk dengar bunyinya.',
    letters: [
      { char: 'А а', sound: '[a]', ex: 'Анна (Anna)', say: 'а', tip: 'Sama persis huruf A' },
      { char: 'К к', sound: '[k]', ex: 'Кот (Kucing)', say: 'к', tip: 'Sama seperti huruf K' },
      { char: 'М м', sound: '[m]', ex: 'Мама (Ibu)', say: 'м', tip: 'Sama seperti huruf M' },
      { char: 'О о', sound: '[o / a]', ex: 'Окно (Jendela)', say: 'о', tip: 'Bertekanan dibaca [o], tanpa tekanan dibaca [a]' },
      { char: 'Т т', sound: '[t]', ex: 'Там (Di sana)', say: 'т', tip: 'Hati-hati: bentuk tulis sambungnya (т) mirip huruf m!' },
    ],
    words: [
      { word: 'Мама', meaning: 'Ibu / Mama', ipa: '[MA-ma]', example: 'Это моя мама.', exampleTranslation: 'Ini ibu saya.', notes: '[mama] • Kata benda' },
      { word: 'Кот', meaning: 'Kucing (jantan)', ipa: '[kot]', example: 'Вот там кот.', exampleTranslation: 'Di sana ada kucing.', notes: '[kot] • Kata benda' },
      { word: 'Там', meaning: 'Di sana', ipa: '[tam]', example: 'Мама там.', exampleTranslation: 'Ibu ada di sana.', notes: '[tam] • Kata keterangan' },
      { word: 'Кто', meaning: 'Siapa', ipa: '[kto]', example: 'Кто там?', exampleTranslation: 'Siapa di sana?', notes: '[kto] • Kata tanya' },
      { word: 'Так', meaning: 'Begitu / Seperti ini', ipa: '[tak]', example: 'Это так.', exampleTranslation: 'Memang begitu.', notes: '[tak] • Kata keterangan' },
    ],
  },
  {
    id: 'ru_step_2',
    num: 'Tahap 2',
    category: 'Alfabet Cyrillic',
    title: '7 Huruf Jebakan Batman (False Friends)',
    desc: 'Waspada! 7 huruf ini bentuknya mirip huruf Latin (B, E, H, P, C, Y, X), tapi bunyinya SAMA SEKALI BEDA di bahasa Rusia.',
    letters: [
      { char: 'В в', sound: '[v]', ex: 'Вода (Air)', say: 'в', tip: 'Mirip B, tapi dibaca V' },
      { char: 'Е е', sound: '[ye]', ex: 'Еда (Makanan)', say: 'е', tip: 'Mirip E, tapi dibaca YE' },
      { char: 'Н н', sound: '[n]', ex: 'Нет (Tidak)', say: 'н', tip: 'Mirip H, tapi dibaca N' },
      { char: 'Р р', sound: '[r]', ex: 'Россия (Rusia)', say: 'р', tip: 'Mirip P, tapi dibaca R jelas' },
      { char: 'С с', sound: '[s]', ex: 'Сестра (Saudari)', say: 'с', tip: 'Mirip C, tapi dibaca S' },
      { char: 'У у', sound: '[u]', ex: 'Утро (Pagi)', say: 'у', tip: 'Mirip Y, tapi dibaca U' },
      { char: 'Х х', sound: '[kh]', ex: 'Хлеб (Roti)', say: 'х', tip: 'Mirip X, tapi dibaca KH (seperti "khas")' },
    ],
    words: [
      { word: 'Нет', meaning: 'Tidak', ipa: '[nyet]', example: 'Нет, спасибо.', exampleTranslation: 'Tidak, terima kasih.', notes: '[nyet] • Partikel negasi' },
      { word: 'Он', meaning: 'Dia (laki-laki)', ipa: '[on]', example: 'Кто он?', exampleTranslation: 'Siapa dia?', notes: '[on] • Kata ganti' },
      { word: 'Она', meaning: 'Dia (perempuan)', ipa: '[a-NA]', example: 'Она там.', exampleTranslation: 'Dia di sana.', notes: '[ana] • Kata ganti (o dibaca a)' },
      { word: 'Утро', meaning: 'Pagi', ipa: '[U-tra]', example: 'Доброе утро!', exampleTranslation: 'Selamat pagi!', notes: '[utra] • Kata benda' },
      { word: 'Сестра', meaning: 'Saudara perempuan', ipa: '[sis-TRA]', example: 'Это моя сестра.', exampleTranslation: 'Ini saudara perempuan saya.', notes: '[sistra] • Kata benda' },
      { word: 'Метро', meaning: 'Kereta bawah tanah (Metro)', ipa: '[mi-TRO]', example: 'Где метро?', exampleTranslation: 'Di mana stasiun metro?', notes: '[mitro] • Kata benda' },
    ],
  },
  {
    id: 'ru_step_3',
    num: 'Tahap 3',
    category: 'Alfabet Cyrillic',
    title: '10 Huruf Unik Rusia #1 (Konsonan & Vokal)',
    desc: 'Huruf khas Cyrillic yang paling sering muncul di setiap kalimat Rusia. Perhatikan bentuk kaki pada Д dan Л.',
    letters: [
      { char: 'Б б', sound: '[b]', ex: 'Брат (Saudara L)', say: 'б', tip: 'Bunyi B (beda dengan В=v)' },
      { char: 'Г г', sound: '[g]', ex: 'Город (Kota)', say: 'г', tip: 'Tiang siku, bunyi G' },
      { char: 'Д д', sound: '[d]', ex: 'Дом (Rumah)', say: 'д', tip: 'Bunyi D (kursif kecilnya mirip huruf g!)' },
      { char: 'З з', sound: '[z]', ex: 'Завтра (Besok)', say: 'з', tip: 'Mirip angka 3, bunyi Z' },
      { char: 'И и', sound: '[i]', ex: 'Или (Atau)', say: 'и', tip: 'Mirip N terbalik, bunyi I (kursifnya mirip u!)' },
      { char: 'Й й', sound: '[y]', ex: 'Мой (Milikku)', say: 'й', tip: 'I pendek dengan topi, bunyi Y di akhir' },
      { char: 'Л л', sound: '[l]', ex: 'Лампа (Lampu)', say: 'л', tip: 'Tenda segitiga, bunyi L' },
      { char: 'П п', sound: '[p]', ex: 'Папа (Ayah)', say: 'п', tip: 'Mirip simbol Pi (π), bunyi P' },
      { char: 'Ф ф', sound: '[f]', ex: 'Фото (Foto)', say: 'ф', tip: 'Bulat tengah, bunyi F' },
      { char: 'Э э', sound: '[e]', ex: 'Это (Ini)', say: 'э', tip: 'Bunyi E tegas (seperti "enak")' },
    ],
    words: [
      { word: 'Привет', meaning: 'Halo (santai)', ipa: '[pri-VYET]', example: 'Привет, как дела?', exampleTranslation: 'Halo, apa kabar?', notes: '[privyet] • Kata sapaan' },
      { word: 'Да', meaning: 'Ya', ipa: '[da]', example: 'Да, это так.', exampleTranslation: 'Ya, memang begitu.', notes: '[da] • Partikel afirmasi' },
      { word: 'Это', meaning: 'Ini / Itu', ipa: '[E-ta]', example: 'Что это?', exampleTranslation: 'Apa ini?', notes: '[eta] • Kata tunjuk' },
      { word: 'Дом', meaning: 'Rumah', ipa: '[dom]', example: 'Это мой дом.', exampleTranslation: 'Ini rumah saya.', notes: '[dom] • Kata benda' },
      { word: 'Вода', meaning: 'Air', ipa: '[va-DA]', example: 'Где вода?', exampleTranslation: 'Di mana air?', notes: '[vada] • Kata benda' },
      { word: 'Друг', meaning: 'Teman', ipa: '[druk]', example: 'Он мой друг.', exampleTranslation: 'Dia teman saya.', notes: '[druk] • Kata benda' },
    ],
  },
  {
    id: 'ru_step_4',
    num: 'Tahap 4',
    category: 'Alfabet Cyrillic',
    title: '11 Huruf Desis, Vokal Rangkap & Tanda',
    desc: 'Tahap terakhir 33 huruf! Mencakup bunyi desis (Ж, Ч, Ш, Щ), vokal rangkap (Ё, Ю, Я), dan tanda pelunak/pengeras.',
    letters: [
      { char: 'Ё ё', sound: '[yo]', ex: 'Всё (Semua)', say: 'ё', tip: 'Selalu mendapat tekanan suara [yo]' },
      { char: 'Ж ж', sound: '[zh]', ex: 'Журнал (Majalah)', say: 'ж', tip: 'Bentuk kumbang, bunyi ZH berat' },
      { char: 'Ц ц', sound: '[ts]', ex: 'Центр (Pusat)', say: 'ц', tip: 'Bunyi TS (seperti "tsunami")' },
      { char: 'Ч ч', sound: '[ch]', ex: 'Чай (Teh)', say: 'ч', tip: 'Mirip angka 4, bunyi CH (seperti "cacing")' },
      { char: 'Ш ш', sound: '[sh]', ex: 'Школа (Sekolah)', say: 'ш', tip: 'Garpu 3 gigi, bunyi SY/SH tebal' },
      { char: 'Щ щ', sound: '[shch]', ex: 'Борщ (Sup borscht)', say: 'щ', tip: 'Garpu berekor, bunyi SHCH lembut panjang' },
      { char: 'Ы ы', sound: '[i tebal]', ex: 'Ты (Kamu)', say: 'ы', tip: 'Vokal khas Rusia: ucapkan I dengan lidah ditarik ke belakang' },
      { char: 'Ь ь', sound: '[pelembut]', ex: 'Мать (Ibu)', say: 'мать', tip: 'Tidak berbunyi sendiri, melunakkan konsonan sebelumnya' },
      { char: 'Ъ ъ', sound: '[pengeras]', ex: 'Объект (Objek)', say: 'объект', tip: 'Tanda jeda keras di antara awalan dan vokal' },
      { char: 'Ю ю', sound: '[yu]', ex: 'Юг (Selatan)', say: 'ю', tip: 'Bunyi YU (seperti "hiu")' },
      { char: 'Я я', sound: '[ya]', ex: 'Я (Saya)', say: 'я', tip: 'R terbalik, bunyi YA (juga berarti "Saya"!)' },
    ],
    words: [
      { word: 'Спасибо', meaning: 'Terima kasih', ipa: '[spa-SI-ba]', example: 'Большое спасибо!', exampleTranslation: 'Terima kasih banyak!', notes: '[spasiba] • Ungkapan' },
      { word: 'Я', meaning: 'Saya / Aku', ipa: '[ya]', example: 'Я дома.', exampleTranslation: 'Saya di rumah.', notes: '[ya] • Kata ganti orang ke-1' },
      { word: 'Ты', meaning: 'Kamu (akrab)', ipa: '[ty]', example: 'Где ты?', exampleTranslation: 'Di mana kamu?', notes: '[ty] • Kata ganti orang ke-2' },
      { word: 'Хорошо', meaning: 'Bagus / Baik / Oke', ipa: '[kha-ra-SHO]', example: 'Всё хорошо.', exampleTranslation: 'Semuanya baik-baik saja.', notes: '[kharasho] • Adverbia' },
      { word: 'Чай', meaning: 'Teh', ipa: '[chai]', example: 'Я люблю чай.', exampleTranslation: 'Saya suka teh.', notes: '[chai] • Kata benda' },
      { word: 'Люблю', meaning: 'Cinta / Suka', ipa: '[lyub-LYU]', example: 'Я тебя люблю.', exampleTranslation: 'Aku mencintaimu.', notes: '[lyublyu] • Kata kerja' },
    ],
  },
  {
    id: 'ru_step_5',
    num: 'Tahap 5',
    category: 'Percakapan',
    title: 'Percakapan & Sopan Santun Sehari-hari',
    desc: 'Selamat! Kamu sudah mengenal seluruh 33 huruf Rusia. Sekarang kuasai kalimat percakapan dasar yang wajib dipakai setiap hari.',
    letters: [],
    words: [
      { word: 'Пожалуйста', meaning: 'Sama-sama / Tolong / Silakan', ipa: '[pa-ZHA-lu-sta]', example: 'Дайте воду, пожалуйста.', exampleTranslation: 'Tolong berikan air.', notes: '[pazhalusta] • Kata sopan santun' },
      { word: 'Пока', meaning: 'Sampai jumpa / Dadah', ipa: '[pa-KA]', example: 'Пока, до завтра!', exampleTranslation: 'Dadah, sampai besok!', notes: '[paka] • Sapaan perpisahan' },
      { word: 'Извините', meaning: 'Permisi / Maaf', ipa: '[iz-vi-NI-tye]', example: 'Извините, где метро?', exampleTranslation: 'Permisi, di mana metro?', notes: '[izvinitye] • Ungkapan sopan' },
      { word: 'Как дела?', meaning: 'Apa kabar?', ipa: '[kak di-LA]', example: 'Привет! Как дела?', exampleTranslation: 'Halo! Apa kabar?', notes: '[kak dila] • Frasa tanya' },
      { word: 'Меня зовут', meaning: 'Nama saya...', ipa: '[mi-NYA za-VUT]', example: 'Меня зовут Иван.', exampleTranslation: 'Nama saya Ivan.', notes: '[minya zavut] • Frasa perkenalan' },
      { word: 'Понимаю', meaning: 'Saya mengerti', ipa: '[pa-ni-MA-yu]', example: 'Я не понимаю.', exampleTranslation: 'Saya tidak mengerti.', notes: '[panimayu] • Kata kerja' },
    ],
  },
  {
    id: 'ru_step_6',
    num: 'Tahap 6',
    category: 'Keseharian',
    title: 'Makanan, Kafe & Belanja Dasar',
    desc: 'Kosakata penting untuk memesan makanan, bertanya harga, dan aktivitas harian di Rusia.',
    letters: [],
    words: [
      { word: 'Хлеб', meaning: 'Roti', ipa: '[khlyep]', example: 'Это свежий хлеб.', exampleTranslation: 'Ini roti segar.', notes: '[khlyep] • Kata benda' },
      { word: 'Молоко', meaning: 'Susu', ipa: '[ma-la-KO]', example: 'Кофе и молоко.', exampleTranslation: 'Kopi dan susu.', notes: '[malako] • Kata benda' },
      { word: 'Кофе', meaning: 'Kopi', ipa: '[KO-fye]', example: 'Один кофе, пожалуйста.', exampleTranslation: 'Satu kopi, tolong.', notes: '[kofye] • Kata benda' },
      { word: 'Вкусно', meaning: 'Enak / Lezat', ipa: '[FKU-sna]', example: 'Это очень вкусно!', exampleTranslation: 'Ini sangat enak!', notes: '[fkusna] • Kata keterangan' },
      { word: 'Сколько стоит?', meaning: 'Berapa harganya?', ipa: '[SKOL-ka STO-it]', example: 'Сколько это стоит?', exampleTranslation: 'Berapa harga barang ini?', notes: '[skolka stoit] • Frasa belanja' },
      { word: 'Сегодня', meaning: 'Hari ini', ipa: '[si-VOD-nya]', example: 'Сегодня тепло.', exampleTranslation: 'Hari ini hangat.', notes: '[sivodnya] • г dibaca v!' },
    ],
  },
];

export const ALL_RUSSIAN_LETTERS: RussianLetter[] = RUSSIAN_STEPS.reduce<RussianLetter[]>(
  (acc, step) => acc.concat(step.letters),
  []
);
