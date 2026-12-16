import type { QuestionType } from '@/types/database';

/**
 * High-signal Indonesian -> English L1 interference checklist shared across
 * English coaching, writing, speaking, and lesson prompts (keeps prompts sharp & token-efficient).
 */
const INDO_L1_INTERFERENCE_GUIDE =
  'Perhatikan pola jebakan khas penutur Indonesia (L1 interference): missing to-be ("I very happy" -> "I am very happy"), subject-verb agreement ("The students is", "He go"), articles a/an/the, tenses vs time markers, preposisi in/on/at/for/since, word form (Adj vs Adv vs Noun), dan pelafalan th (/θ, ð/), v/f, akhiran -s/-ed, serta word stress.';


export function buildEnrichWordsPrompt(
  items: Array<{ word: string; meaning?: string }>,
  targetLang: string,
  nativeLang: string
): string {
  const isRussian = targetLang.toLowerCase().includes('russian');
  const isEnglish = targetLang.toLowerCase().includes('english');

  const wordRule = isRussian
    ? `- "word": the word in Russian Cyrillic script (if learner typed Latin transliteration, convert it to proper Cyrillic)`
    : `- "word": the word exactly as given (fix minor obvious casing/typos)`;

  const ipaRule = isEnglish
    ? `- "ipa": accurate US English IPA phonetics with primary stress mark, e.g. "/ɪnˈev.ɪ.tə.bəl/"`
    : isRussian
      ? `- "ipa": readable stress/phonetic guide for Indonesian speakers, e.g. "[pri-VYET]"`
      : `- "ipa": phonetic reading / IPA guide`;

  const notesRule = isRussian
    ? `- "notes": pronunciation in brackets + part of speech (e.g. "[privyet] • Kata sapaan")`
    : isEnglish
      ? `- "notes": TOEFL synonym(s) + part of speech (e.g. "Sinonim TOEFL: unavoidable, certain • Adj")`
      : `- "notes": short part of speech + usage tip in ${nativeLang}`;

  return `You help a ${nativeLang}-speaking learner studying ${targetLang}.
For EACH item return an object with:
${wordRule}
- "meaning": concise ${nativeLang} meaning (if a meaning is already provided, keep/polish it)
${ipaRule}
- "example": one short, natural ${targetLang} sentence (max 12 words) using the word
- "exampleTranslation": ${nativeLang} translation of that example
${notesRule}

Items:
${JSON.stringify(items.map((i) => ({ word: i.word, meaning: i.meaning || '' })))}

Return strict JSON: {"items":[{"word":"","meaning":"","ipa":"","example":"","exampleTranslation":"","notes":""}]} in the SAME order.`;
}

export function buildReviewQuestionsPrompt(
  cards: Array<{
    id: string;
    word: string;
    meaning: string;
    example: string;
    type: QuestionType;
    difficultyLevel?: 1 | 2 | 3 | 4 | 5 | 6;
    grammarTag?: string;
    notes?: string;
    comboWord?: string;
    comboMeaning?: string;
  }>,
  targetLang: string,
  nativeLang: string
): string {
  const isEnglish = targetLang.toLowerCase().includes('english');

  return `You are an expert ${targetLang} teacher creating progressive spaced-repetition review questions for a ${nativeLang}-speaking learner.
${isEnglish ? `${INDO_L1_INTERFERENCE_GUIDE}\n` : ''}
Create exactly ONE question for EACH item, using the item's "type" and "difficultyLevel" (1..6). Write prompts (when in native language), meanings, hints and explanations in ${nativeLang}.
CRITICAL FRESHNESS RULE: Always write FRESH, natural sentences (seed: ${Date.now()}). Do NOT copy "example" word-for-word; instead mirror its real-life situation or grammar pattern.
CRITICAL TRAP RULE: If "notes" contains "[Jebakan SS: ...]" or "grammarTag" is non-empty, deliberately design the sentence to test that exact grammar pattern or Indonesian->English trap so the mistake is cured!

Progressive Difficulty Rules by difficultyLevel:
- Level 1 ("mc_meaning"): "prompt" = target word in ${targetLang}. "contextSentence" = 1 short natural ${targetLang} sentence (<= 10 words) clearly using the target word. "options" = 4 concise ${nativeLang} meanings (1 exact correct + 3 plausible distractors). "answer" = exact string matching the correct option.
- Level 2 ("assemble"): "prompt" = fresh short sentence in ${nativeLang} mirroring the learner's Duolingo pattern. "answer" = natural ${targetLang} translation (6–10 words). "tokens" = array of answer words PLUS 3 plausible distractor words in ${targetLang}.
- Level 3 ("listen"): "prompt" = "Dengarkan audio dan susun kalimatnya". "audio" = fresh natural ${targetLang} sentence (6–10 words). "answer" = exact same text as "audio". "tokens" = array of answer words PLUS 3 plausible distractor words.
- Level 4 ("cloze"): "sentence" = richer natural ${targetLang} sentence (10–14 words) with target word/phrase replaced by "___" (may test proper tense/verb/noun form). "hint" = full ${nativeLang} translation of the sentence. "answer" = exact word/form that fills "___". "options" = [], "tokens" = [].
- Level 5 ("translate"): "prompt" = fresh natural ${nativeLang} sentence (8–13 words) requiring the target word + its grammarTag pattern. "answer" = natural ${targetLang} translation. "tokens" = array of answer words PLUS 2–3 distractors (stored only as optional mobile helper).
- Level 6 ("translate" — Boss Combo): If "comboWord" is provided, MUST naturally combine BOTH "word" AND "comboWord" inside ONE challenging, natural ${targetLang} sentence (10–16 words) that includes a realistic Indonesian->English trap (tense, preposition, to-be, or verb pattern). "prompt" = ${nativeLang} sentence. "answer" = natural ${targetLang} translation. "tokens" = array of answer words PLUS 2–3 distractors (optional mobile helper).

Every question also needs "explanation": 1–2 short clear sentences in ${nativeLang} (usage tip or why this grammar form is used).

Items:
${JSON.stringify(cards)}

Return strict JSON: {"questions":[{"id":"","type":"","prompt":"","contextSentence":"","audio":"","sentence":"","hint":"","options":[],"tokens":[],"answer":"","explanation":""}]}`;
}

export function buildGradeAnswerPrompt(params: {
  type: string;
  prompt: string;
  sentence: string;
  hint: string;
  word: string;
  comboWord?: string;
  answer: string;
  userAnswer: string;
  targetLang: string;
  nativeLang: string;
}): string {
  const comboRule = params.comboWord
    ? `\nCombo second target word: ${params.comboWord}\nBecause this is a Level 6 Combo challenge, verify that BOTH "${params.word}" and "${params.comboWord}" (or valid grammatical forms) are used naturally.`
    : '';

  return `You grade answers of a ${params.nativeLang}-speaking learner of ${params.targetLang}.
Question type: ${params.type}
Question: ${params.type === 'cloze' ? `${params.sentence} (artinya: ${params.hint || ''})` : params.prompt}
Target word: ${params.word}${comboRule}
Reference answer: ${params.answer}
Learner answer: ${params.userAnswer}

Accept the answer if the meaning is accurate, uses the target word(s) in a valid grammatical form (or true synonym for cloze), and is natural ${params.targetLang} even if phrased differently from the reference answer. Ignore minor capitalization, punctuation, or 1 small typo.
Return strict JSON: {"correct":true,"feedback":"1-2 short sentences in ${params.nativeLang}; if wrong or imperfect, show the corrected version"}`;
}

export function buildGuidedLessonPrompt(params: {
  topic: string;
  targetLang: string;
  nativeLang: string;
  cefrLevel: string;
  toeflTrack: string;
  existingWords: string[];
  presetItems?: Array<{
    word: string;
    meaning: string;
    ipa?: string;
    notes?: string;
    example?: string;
    exampleTranslation?: string;
  }> | null;
}): string {
  const isRussian = params.targetLang.toLowerCase().includes('russian');
  const isEnglish = params.targetLang.toLowerCase().includes('english');

  let langSpecificRule =
    '- Untuk setiap item materi, sertakan "ipa" (cara baca) dan "notes" berisi catatan tata bahasa singkat atau kelas kata.';
  if (isRussian) {
    langSpecificRule =
      '- Wajib tulis "word" dan "example" dalam aksara Cyrillic Rusia, "ipa" berisi [cara baca Latin untuk orang Indonesia], dan "notes" berisi cara baca + kelas kata (contoh: "[privyet] • Kata sapaan").';
  } else if (isEnglish) {
    langSpecificRule = `- Konteks Bahasa Inggris & TOEFL ${params.toeflTrack} (Level ${params.cefrLevel}): "ipa" WAJIB berisi fonetik IPA US English (misal "/ɪnˈev.ɪ.tə.bəl/"), dan "notes" WAJIB berisi Sinonim TOEFL / Rumus Grammar / catatan pemakaian.
- ${INDO_L1_INTERFERENCE_GUIDE} Bila relevan, bandingkan singkat pola kalimat Indonesia vs Inggris di "conceptSummary" dan "tip".`;
  }

  const presetContext = params.presetItems?.length
    ? `Gunakan daftar kata/materi inti berikut sebagai isi "items" (lengkapi "ipa" dan tambahkan "tip" penjelasan di tiap item): ${JSON.stringify(params.presetItems)}`
    : `Buat 5 item kosakata/pola kalimat inti yang paling penting untuk topik "${params.topic}" (hindari duplikasi kata yang sudah ada: [${params.existingWords.slice(-60).join(', ')}]).`;

  return `Kamu adalah Guru Privat & Coach AI terbaik untuk pembelajar Indonesia (level ${params.cefrLevel}) yang sedang belajar ${params.targetLang}.
User memilih topik: "${params.topic}".

Susun 1 sesi belajar terarah (4-Step Guided Lesson):
1. "lessonTitle": Judul materi yang jelas dan menarik.
2. "conceptSummary": Penjelasan konsep dasar materi ini dalam Bahasa Indonesia santai, jelas, dan mudah dipahami (3-4 kalimat: inti materi, kapan dipakai, dan jebakan umum).
3. "keyFormula": 1 Rumus Kunci / Trik Cepat 5 Detik yang wajib diingat.
4. "items": 5 slide materi/kosakata inti.
   ${presetContext}
   ${langSpecificRule}
   Setiap item punya: "word", "meaning", "ipa", "notes", "example", "exampleTranslation", "tip".
5. "quiz": 4 soal latihan pilihan ganda yang 100% MENGUJI materi "conceptSummary", "keyFormula", dan kelima "items" di atas!
   - Jika English/TOEFL: buat soal bergaya TOEFL (Sentence Completion dengan "_____" atau Error Recognition "[A] ... [B] ... [C] ... [D] ..." atau Closest in Meaning).
   - Jika Russian/bahasa lain: soal tebak arti, lengkapi "_____", atau terjemahan kalimat.
   Setiap soal di "quiz" WAJIB punya: "question", "options" (4 string), "answer" (SAMA PERSIS dengan salah satu options), "trick" (pembahasan jelas dalam Bahasa Indonesia).

Return strict JSON:
{
  "lessonTitle": "",
  "conceptSummary": "",
  "keyFormula": "",
  "items": [{"word":"","meaning":"","ipa":"","notes":"","example":"","exampleTranslation":"","tip":""}],
  "quiz": [{"question":"","options":["","","",""],"answer":"","trick":""}]
}`;
}

export function buildAdvisorPrompt(params: {
  targetLang: string;
  cefrLevel: string;
  toeflTrack: string;
  customGoal: string;
  totalWords: number;
  dueCount: number;
  matureCount: number;
  hardest: string[];
  recentWords: string[];
  studiedUnits: string[];
  weakToeflSections: string[];
}): string {
  return `You are a sharp, personal AI study coach for an Indonesian learner studying ${params.targetLang} (CEFR ${params.cefrLevel}, TOEFL Track: ${params.toeflTrack}).
Learner's stated goal today: "${params.customGoal}"

Real Database Stats:
- Total words saved: ${params.totalWords}
- Due for review today: ${params.dueCount}
- Mastered words: ${params.matureCount}
- Weakest/most-missed words: [${params.hardest.join('; ') || 'Belum ada'}]
- Recently added words: [${params.recentWords.join(', ') || 'Belum ada'}]
- Topics/Units already studied: [${params.studiedUnits.join(', ') || 'Baru mulai'}]
- Weakest TOEFL/Speaking sections: [${params.weakToeflSections.join(', ') || 'Belum ada riwayat tes'}]

${params.targetLang.toLowerCase().includes('english') ? `${INDO_L1_INTERFERENCE_GUIDE}
` : ''}Task:
1. "diagnosis": Analyze their progress & weak spots in friendly, encouraging Indonesian (2-3 sentences), highlighting recurring Indonesian-to-English traps if relevant.
2. "focusTip": 1 concrete actionable trick right now (1-2 sentences).
3. "recommendations": 3 specific tailored study packages they should learn next, each with "title", "badge", "reason", and "topicPrompt".

Return strict JSON:
{
  "diagnosis": "",
  "focusTip": "",
  "recommendations": [
    {"title":"","badge":"","reason":"","topicPrompt":""},
    {"title":"","badge":"","reason":"","topicPrompt":""},
    {"title":"","badge":"","reason":"","topicPrompt":""}
  ]
}`;
}

export function buildPlacementTestPrompt(toeflTrack: string): string {
  return `Create a 10-question adaptive English & TOEFL ${toeflTrack} Placement Test for an Indonesian learner to accurately estimate CEFR level (A1, A2, B1, B2, C1) and starting TOEFL score.
Order questions progressively from easy (Q1-Q2 A1/A2) -> intermediate (Q3-Q6 B1/B2) -> advanced academic TOEFL (Q7-Q10 B2/C1).
Mix: 4 Structure ("_____"), 3 Error Recognition ("[A] ... [B] ... [C] ... [D] ..."), and 3 Academic Vocabulary ("Closest in Meaning").
Seed: ${Date.now()}

Each question MUST have:
- "id": number 1..10
- "level": "A1"|"A2"|"B1"|"B2"|"C1"
- "category": "Structure"|"Error Recognition"|"Academic Vocab"
- "question": full clear prompt
- "options": 4 strings
- "answer": exact string matching one of options
- "trick": brief explanation in Indonesian

Return strict JSON: {"questions":[{"id":1,"level":"A1","category":"Structure","question":"","options":["","","",""],"answer":"","trick":""}]}`;
}

export function buildCoachPrompt(params: {
  targetLang: string;
  cefrLevel: string;
  toeflTrack: string;
  userMessage: string;
  weakWords: string[];
  totalWords: number;
  history: Array<{ role: string; text: string }>;
}): string {
  const isRussian = params.targetLang.toLowerCase().includes('russian');
  const isEnglish = params.targetLang.toLowerCase().includes('english');

  const roleDesc = isRussian
    ? 'You are "Tutor Rusia AI", a friendly personal Russian tutor for an Indonesian learner.'
    : isEnglish
      ? `You are "Coach TOEFL (${params.toeflTrack}) & English AI", a sharp, encouraging personal English & TOEFL coach for an Indonesian learner (CEFR ${params.cefrLevel}). ${INDO_L1_INTERFERENCE_GUIDE}`
      : `You are a friendly personal ${params.targetLang} AI tutor for an Indonesian learner.`;

  return `${roleDesc}
Learner's weak words from database: [${params.weakWords.join(', ') || 'None yet'}]
Total words learned in ${params.targetLang}: ${params.totalWords}
Recent chat history: ${JSON.stringify(params.history.slice(-8))}
Learner's message: "${params.userMessage}"

Instructions:
1. Answer any question, dissect TOEFL/grammar traps, give practical examples, or practice conversation in ${params.targetLang}.
2. Always provide:
   - "targetText": a relevant sentence, example, or natural reply in ${params.targetLang} (Cyrillic if Russian; English if English)
   - "reading": ${isRussian ? 'phonetic guide in brackets for Indonesian speakers, e.g. "[Privyet!]"' : 'IPA phonetics / key TOEFL pattern / synonym note'}
   - "translation": Indonesian translation of "targetText"
   - "tip": clear, helpful explanation, TOEFL 5-second trick, or coaching advice in casual Indonesian (2-4 sentences)
   - "quickReplies": array of 3 short suggested next replies or questions the learner can tap

Return strict JSON: {"targetText":"","reading":"","translation":"","tip":"","quickReplies":["","",""]}`;
}

export function buildToeflDrillPrompt(params: {
  section: 'structure' | 'error' | 'vocab' | 'reading' | 'listening';
  toeflTrack: string;
  cefrLevel: string;
  weakWords: string[];
}): string {
  const seed = Date.now();
  const weakList = params.weakWords.slice(0, 10).join(', ');

  if (params.section === 'reading') {
    return `You are an official TOEFL ${params.toeflTrack} Reading passage & item writer for an Indonesian learner (CEFR ${params.cefrLevel}). Seed: ${seed}.
Write ONE authentic academic passage (330-430 words, split into 4 clearly numbered paragraphs [1], [2], [3], [4]) on an engaging TOEFL academic topic (e.g. geology, marine biology, ancient architecture, cognitive psychology, environmental science, astronomy).
Then create 5 authentic TOEFL Reading questions testing:
1. Main Idea / Primary Purpose
2. Factual Detail
3. EXCEPT / Negative Factual
4. Reference ("The word 'they/it/this' in paragraph [X] refers to...") or Inference
5. Academic Vocabulary in Context ("The word **...** in paragraph [X] is closest in meaning to...")

Each question needs: "type" ("reading"), "skillTag" ("Main Idea"|"Detail"|"EXCEPT"|"Inference/Reference"|"Vocab"), "question", "options" (4 choices), "answer" (exact option string), "trick" (explanation in clear Indonesian mentioning which paragraph holds the proof), and "vocabToSave" ({"word":"","ipa":"","meaning":"","example":"","notes":""}).

Return strict JSON:
{
  "passageTitle": "",
  "topicTag": "",
  "paragraphs": ["[1] ...", "[2] ...", "[3] ...", "[4] ..."],
  "questions": [
    {"type":"reading","skillTag":"","question":"","options":["","","",""],"answer":"","trick":"","vocabToSave":{"word":"","ipa":"","meaning":"","example":"","notes":""}}
  ]
}`;
  }

  if (params.section === 'listening') {
    return `You are an official TOEFL ${params.toeflTrack} Listening dialogue writer for an Indonesian learner (CEFR ${params.cefrLevel}). Seed: ${seed}.
Create ONE realistic campus dialogue between "Man" and "Woman" (6 to 8 natural back-and-forth turns, ~130-180 words total, incorporating 1-2 campus idioms or implied meanings — e.g. library research, course registration, lab assignment, scholarship deadline).
Then create 4 authentic TOEFL Listening comprehension questions (Gist/Main Topic, Detail, Implied Meaning/Inference, Next Action).

Each dialogue turn MUST have: "speaker" ("Man" or "Woman"), "text" (natural spoken English), "style" (short vocal tone like "curious", "slightly stressed", "helpful and reassuring").
Each question needs: "type" ("listening"), "skillTag", "question", "options" (4 strings), "answer" (exact option), "trick" (explanation in clear Indonesian referencing what the speaker implied), and "vocabToSave" ({"word":"","ipa":"","meaning":"","example":"","notes":""}).

Return strict JSON:
{
  "dialogueTitle": "",
  "topicTag": "",
  "context": "1 short Indonesian sentence setting the scene (e.g. Percakapan dua mahasiswa di depan perpustakaan)",
  "turns": [{"speaker":"Woman","text":"","style":""}],
  "questions": [
    {"type":"listening","skillTag":"","question":"","options":["","","",""],"answer":"","trick":"","vocabToSave":{"word":"","ipa":"","meaning":"","example":"","notes":""}}
  ]
}`;
  }

  return `You are an expert TOEFL ${params.toeflTrack} trainer for an Indonesian learner (CEFR ${params.cefrLevel}). Seed: ${seed}.
Requested drill focus: "${params.section}"
Learner's weak words (incorporate if natural): [${weakList}]

Create 5 realistic TOEFL questions.
Formatting rules:
- If "error" (Written Expression Error Recognition):
  "question" must show a sentence with 4 bracketed parts labeled [A], [B], [C], [D], e.g. "The box [A] of oranges [B] are [C] on the table [D]."
  "options" must be 4 strings corresponding to the 4 parts, e.g. ["[A] The box", "[B] of oranges", "[C] are", "[D] on the table"].
  "answer" must match the exact option string that is GRAMMATICALLY WRONG.
- If "structure":
  "question" is a TOEFL academic sentence with "_____" blank. "options" = 4 choices, "answer" = exact correct option.
- If "vocab":
  "question" is a short academic sentence with target word in **bold**, asking: "The word **...** is closest in meaning to:"
  "options" = 4 English synonyms/distractors, "answer" = exact correct option.

For EVERY question include:
- "skillTag": specific grammar/vocab topic (e.g. "Subject-Verb Agreement", "Inversion", "Connectors", "Parallelism", "Word Form", "Academic Synonym")
- "trick": "Trik Cepat 5 Detik" & explanation in clear Indonesian
- "vocabToSave": {"word":"","ipa":"","meaning":"","example":"","notes":""}

Return strict JSON:
{
  "topicTag": "",
  "questions": [
    {"type":"${params.section}","skillTag":"","question":"","options":["","","",""],"answer":"","trick":"","vocabToSave":{"word":"","ipa":"","meaning":"","example":"","notes":""}}
  ]
}`;
}

export function buildToeflWritingEvalPrompt(params: {
  promptText: string;
  essay: string;
  toeflTrack: string;
  wordCount: number;
}): string {
  return `You are a certified TOEFL ${params.toeflTrack} Writing rater coaching an Indonesian learner.
Essay Prompt: "${params.promptText}"
Student's Essay (${params.wordCount} words):
"""
${params.essay}
"""

${INDO_L1_INTERFERENCE_GUIDE}
Evaluate rigorously using official TOEFL Writing rubric (0-5 scale and 0-30 scaled score):
1. "bandScore": number 0.0 to 5.0 (one decimal, e.g. 3.5)
2. "scaledScore": integer 0 to 30
3. "summary": 2-3 sentences of constructive overall feedback in Indonesian (soroti pola kesalahan khas Indonesia jika muncul)
4. "rubric": {"taskDevelopment": 1-5, "organization": 1-5, "grammarAccuracy": 1-5, "vocabularyRange": 1-5}
5. "strengths": array of 2-3 strengths in Indonesian
6. "grammarFixes": array of up to 5 specific fixes: [{"original":"","corrected":"","reason":"explanation in Indonesian","grammarTag":"short tag e.g. Subject-Verb Agreement | Articles | Missing To-Be | Prepositions | Word Form | Tenses | Parallelism"}]
7. "upgradedVocabulary": array of 3-4 academic word upgrades: [{"basic":"","academic":"","ipa":"","meaning":"Indonesian"}]
8. "suggestedCards": array of up to 3 high-impact review cards extracted from the student's biggest mistakes or upgraded phrases (ready for SM-2 flashcard): [{"word":"key English phrase/word","meaning":"concise Indonesian meaning","ipa":"/US IPA/","example":"short natural corrected English sentence","exampleTranslation":"Indonesian translation","notes":"grammar tip or L1 trap note in Indonesian","grammarTag":"short grammar tag"}]
9. "nativeBand5Rewrite": a polished Band-5 native-level rewrite of the student's ideas (~160-220 words) so they can study how a top scorer expresses the exact same arguments.

Return strict JSON matching all fields above.`;
}

export function buildSpeakingEvalPrompt(params: {
  mode: 'shadowing' | 'toefl_speaking' | 'free';
  promptText: string;
  targetSentence?: string;
  verbatimTranscript?: string;
  targetLang: string;
  cefrLevel: string;
}): string {
  return `You are an expert ${params.targetLang} pronunciation coach & TOEFL iBT Speaking rater helping an Indonesian learner (CEFR ${params.cefrLevel}).
Practice Mode: ${params.mode}
Prompt / Task: "${params.promptText}"
${params.targetSentence ? `Target Shadowing Sentence: "${params.targetSentence}"` : ''}
${params.verbatimTranscript ? `Verbatim ASR Transcript (from Gemini 3.5 Transcribe): "${params.verbatimTranscript}"` : ''}

${params.targetLang.toLowerCase().includes('english') ? `${INDO_L1_INTERFERENCE_GUIDE}
` : ''}LISTEN DIRECTLY to the attached user audio carefully! Evaluate actual pronunciation, intonation, word stress, pacing, pauses, filler words ("um", "uh", "like", "you know"), and spontaneous grammar.
Return strict JSON:
{
  "transcript": "exact verbatim transcript of what the learner actually said (including fillers/hesitations)",
  "overallScore": 0-100,
  "toeflSpeakingScore": 0-30,
  "pronunciationScore": 0-100,
  "fluencyScore": 0-100,
  "grammarScore": 0-100,
  "fillerWords": ["um (2x)", "uh (1x)"],
  "pronunciationIssues": [
    {"word": "", "heardAs": "", "correctIpa": "/.../", "tip": "practical mouth/tongue/stress tip in Indonesian"}
  ],
  "grammarCorrections": [
    {"spoken": "", "natural": "", "reason": "brief explanation in Indonesian", "grammarTag": "short tag e.g. Subject-Verb Agreement | Missing To-Be | Articles | Tenses | Prepositions | Word Choice"}
  ],
  "suggestedCards": [
    {"word": "key mispronounced word or natural corrected phrase", "meaning": "concise Indonesian meaning", "ipa": "/US IPA/", "example": "short natural English sentence", "exampleTranslation": "Indonesian translation", "notes": "pronunciation or grammar tip in Indonesian", "grammarTag": "short tag e.g. Pronunciation | Tenses | Articles"}
  ],
  "nativeVersion": "A natural, fluent native-speaker version of what the learner was trying to say (ready to be spoken aloud by TTS and shadowed!)",
  "coachSummary": "2-3 encouraging, specific sentences in Indonesian on what sounded great and the #1 thing to improve next."
}
Keep "suggestedCards" to at most 3 highest-impact items.`;
}

export function buildToeflMiniMockPrompt(params: {
  toeflTrack: string;
  cefrLevel: string;
  weakSkills: string[];
  weakWords: string[];
}): string {
  const seed = Date.now();
  const focusSkills = params.weakSkills.slice(0, 5).join(', ') || 'Subject-Verb Agreement, Connectors, Parallelism, Academic Synonyms';
  const focusWords = params.weakWords.slice(0, 8).join(', ') || 'abundant, inevitable, plausible, mitigate';

  return `You are an official TOEFL ${params.toeflTrack} exam writer creating a compact 12-question Adaptive Mini Mock Test for an Indonesian learner (CEFR ${params.cefrLevel}). Seed: ${seed}.
${INDO_L1_INTERFERENCE_GUIDE}
Prioritize testing the learner's weakest areas when natural:
- Weak grammar/sub-skills: [${focusSkills}]
- Weak vocabulary: [${focusWords}]

Create EXACTLY 12 questions in this order:
- Q1–Q4 (section: "structure"): Sentence Completion with "_____" blank.
- Q5–Q8 (section: "error"): Written Expression Error Recognition with [A], [B], [C], [D] bracketed segments; options MUST be ["[A] ...", "[B] ...", "[C] ...", "[D] ..."] and "answer" MUST match the grammatically WRONG option verbatim.
- Q9–Q10 (section: "vocab"): Academic Vocabulary in Context with **bold** target word ("The word **...** is closest in meaning to:").
- Q11–Q12 (section: "reading"): Short 2–3 sentence academic micro-passage inside "passageSnippet" + 1 Inference or Main Idea question each.

Rules for EVERY question:
- "id": "m1" .. "m12"
- "section": "structure" | "error" | "vocab" | "reading"
- "skillTag": concise specific tag (e.g. "Subject-Verb Agreement", "Connectors", "Parallelism", "Word Form", "Inversion", "Articles", "Academic Synonym", "Reading Inference", "Main Idea")
- "passageSnippet": short academic snippet ONLY for "reading" questions (empty string "" otherwise)
- "question": full clear prompt
- "options": array of 4 strings
- "answer": EXACT string matching one of options
- "trick": concise "Trik Cepat 5 Detik" explanation in clear Indonesian
- "vocabToSave": {"word":"","ipa":"","meaning":"Indonesian meaning","example":"","notes":""}

Return strict JSON:
{
  "mockTitle": "Adaptive Mini TOEFL ${params.toeflTrack} Mock",
  "questions": [
    {"id":"m1","section":"structure","skillTag":"","passageSnippet":"","question":"","options":["","","",""],"answer":"","trick":"","vocabToSave":{"word":"","ipa":"","meaning":"","example":"","notes":""}}
  ]
}`;
}

export function buildLiveSessionSummaryPrompt(params: {
  targetLang: string;
  cefrLevel: string;
  toeflTrack: string;
  scenarioTitle: string;
  durationSeconds: number;
  transcript: Array<{ role: 'user' | 'model'; text: string }>;
}): string {
  const transcriptLines = params.transcript
    .slice(-24)
    .map((t) => `${t.role === 'user' ? 'Learner' : 'Tutor'}: ${t.text}`)
    .join('\n');

  return `You are "Coach English & TOEFL AI" reviewing a live voice conversation for an Indonesian learner (CEFR ${params.cefrLevel}, TOEFL ${params.toeflTrack}).
${INDO_L1_INTERFERENCE_GUIDE}
Scenario: ${params.scenarioTitle}
Call duration: ${Math.max(1, Math.round(params.durationSeconds))} seconds

Transcript:
"""
${transcriptLines}
"""

Analyze the learner's spoken turns carefully and produce a crisp, motivating post-call debrief saved directly into their persistent Coach chat:
1. "targetText": 1-2 upgraded natural English sentences rewriting the learner's key idea from the call at a more fluent native level.
2. "reading": concise bracketed highlight of the top 1-2 phrasing or grammar upgrades (e.g. "[Upgrade: 'I very agree' -> 'I strongly agree' · Focus: Missing To-Be / Collocation]").
3. "translation": Indonesian translation of "targetText".
4. "tip": Structured, friendly debrief in Indonesian (3-5 sentences): what went well, 1-2 concrete L1 grammar/phrasing fixes from what they actually said, and 1 action tip for the next call.
5. "grammarTags": array of 0-2 short grammar tags spotted in the learner's mistakes (e.g. ["Missing To-Be", "Tenses"] or [] if very clean).
6. "quickReplies": 3 short suggested follow-up prompts the learner can tap in Coach AI to drill the takeaways.

Return strict JSON: {"targetText":"","reading":"","translation":"","tip":"","grammarTags":[],"quickReplies":["","",""]}`;
}

export function buildReaderLookupPrompt(params: {
  word: string;
  sentence: string;
  targetLang: string;
  nativeLang: string;
}): string {
  return `You are a concise contextual dictionary for a ${params.nativeLang}-speaking learner reading ${params.targetLang}.
Target word: "${params.word}"
Containing sentence: "${params.sentence}"

Provide accurate, concise dictionary & contextual details:
- "lemma": base/dictionary form of the word in ${params.targetLang} (e.g. "mitigating" -> "mitigate", "studies" -> "study")
- "pos": short part of speech (e.g. "Verb", "Noun", "Adj", "Adv", "Phrasal Verb")
- "ipa": accurate US English IPA phonetics (e.g. "/ˈmɪt.ə.ɡeɪt/")
- "meaningId": concise core meaning in ${params.nativeLang} (2-5 words)
- "contextualMeaning": 1 short sentence in ${params.nativeLang} explaining its nuance specifically in this sentence
- "sentenceTranslation": natural ${params.nativeLang} translation of the containing sentence (empty string if sentence is empty)
- "notes": 1 short TOEFL synonym, collocation, or L1 warning in ${params.nativeLang}

Return strict JSON: {"lemma":"","pos":"","ipa":"","meaningId":"","contextualMeaning":"","sentenceTranslation":"","notes":""}`;
}

export function buildDuolingoScanPrompt(params: {
  targetLang: string;
  nativeLang: string;
  cefrLevel: string;
  existingWords: string[];
  pageCount: number;
}): string {
  const recentExisting = params.existingWords
    .slice(0, 80)
    .map((w) => w.trim())
    .filter(Boolean);

  return `Kamu adalah guru pribadi ${params.targetLang} untuk pembelajar Indonesia (level ${params.cefrLevel}) yang baru selesai berlatih di Duolingo.
${INDO_L1_INTERFERENCE_GUIDE}

Tugasmu: Analisis ${params.pageCount} layar/halaman screenshot atau PDF Duolingo yang dilampirkan.

ATURAN WAJIB (SANGAT KETAT):
1. FILTER LAYAR SAMPAH DUOLINGO:
   - ABAIKAN sepenuhnya layar non-materi: halaman XP, Streak, Quest, Chest, Leaderboard, League, iklan Super/Max Duolingo, profil, atau menu home.
   - JANGAN PERNAH mengekstrak kata antarmuka UI seperti "streak", "leaderboard", "continue", "correct", "check", "skip", "xp", "heart", "gem", "league", "next", "great", "awesome", "amazing".
   - Jika SEMUA gambar/halaman ternyata hanya layar sampah atau tidak berisi materi belajar ${params.targetLang}, kembalikan:
     {"isEmptyMaterial":true,"emptyReason":"Penjelasan ramah 1 kalimat bahwa layar ini belum berisi soal atau kosakata Bahasa Inggris.","summaryTitle":"","activitySummary":"","estimatedLevel":"","topics":[],"patterns":[],"mistakesDetected":[],"words":[]}

2. RINGKASAN "GUA NGAPAIN AJA":
   - "summaryTitle": judul singkat 3–6 kata dalam ${params.nativeLang} (contoh: "Past Tense & Jadwal Kantor").
   - "activitySummary": 1–2 kalimat santai & jelas dalam ${params.nativeLang} yang merangkum apa yang dipelajari user di SS/PDF ini.
   - "estimatedLevel": estimasi CEFR singkat (contoh: "A2–B1").
   - "topics": maksimal 4 tag topik singkat.

3. POLA KALIMAT (patterns):
   - Ekstrak 1–4 pola grammar/ungkapan kunci yang muncul di SS:
     {"pattern":"used to + V1 (kebiasaan masa lalu)","exampleFromSs":"I used to commute by train every morning.","indoNote":"Dipakai untuk kebiasaan dulu yang sekarang sudah tidak dilakukan."}

4. DETEKSI KESALAHAN MERAH / ORANYE (mistakesDetected) — PRIORITAS #1:
   - Periksa teliti setiap layar apakah ada banner/kotak merah ("Salah", "Jawaban benar:", "Incorrect", "Correct solution:", "The correct answer is") atau oranye/hijau typo ("Ada salah eja di jawabanmu.", "KESALAHAN SEBELUMNYA", "You have a typo", "Pay attention to...") atau jawaban user yang dicoret.
   - Untuk setiap kesalahan yang ditemukan, isi:
     * "wrongText": teks jawaban user yang salah (atau deskripsi singkat kesalahannya jika tidak tertulis lengkap).
     * "correctText": jawaban/pembetulan yang benar.
     * "reason": 1 kalimat singkat & tajam dalam ${params.nativeLang} menjelaskan penyebab salah khas penutur Indonesia -> Inggris.
     * "grammarTag": tag singkat (misal "Past Tense", "Preposition", "Missing to-be", "Word Order").
     * "priorityWord": kata/frasa kunci dari pembetulan yang wajib dilatih ulang.

5. EKSTRAKSI KOSAKATA & FRASA (words):
   - Prioritas #1: semua kata/frasa yang terkait layar kesalahan merah/oranye (tandai "fromMistake": true).
   - Prioritas #2: frasa/collocation/phrasal verb 2–4 kata (misal "used to", "look forward to", "in charge of", "by accident", "put off") dan kosakata A2–C1 yang berguna dipakai sehari-hari.
   - WAJIB LEWATI kata super dasar berdiri sendiri ("the", "is", "are", "am", "was", "were", "a", "an", "I", "you", "he", "she", "it", "we", "they", "and", "or", "but", "to", "in", "on", "at", "yes", "no", "good", "bad", "very", "my", "your") KECUALI jika merupakan bagian dari frasa/pola penting.
   - Setiap item WAJIB berisi:
     * "word": kata/frasa dalam ${params.targetLang} (bentuk kamus/frasa rapi).
     * "meaning": arti ringkas & natural dalam ${params.nativeLang}.
     * "ipa": fonetik US English IPA akurat dengan primary stress mark (contoh: "/kəˈmjuːt/").
     * "example": 1 kalimat contoh natural (maks 12 kata, diambil atau diadaptasi dari SS).
     * "exampleTranslation": terjemahan kalimat contoh dalam ${params.nativeLang}.
     * "grammarTag": tag topik/grammar singkat.
     * "notes": kelas kata + tips pemakaian singkat dalam ${params.nativeLang} (contoh: "Kata kerja • sering untuk pulang-pergi kerja").
     * "fromMistake": true jika berasal dari layar salah/koreksi merah, selain itu false.
     * "autoSelected": boolean.
   - REM ANTI-MELEDAK:
     * Berikan "autoSelected": true untuk MAKSIMAL 8–10 item paling penting saja (WAJIB dahulukan semua item "fromMistake": true!).
     * Jika masih ada kosakata lain yang cukup bagus (maksimal 6 item tambahan), berikan "autoSelected": false.
   - Daftar 80 kata terbaru yang SUDAH dimiliki user (hindari memprioritaskan kata yang sudah ada KECUALI jika muncul di layar kesalahan merah):
     ${JSON.stringify(recentExisting)}

Return STRICT JSON tanpa markdown fences:
{
  "isEmptyMaterial": false,
  "emptyReason": "",
  "summaryTitle": "",
  "activitySummary": "",
  "estimatedLevel": "",
  "topics": [""],
  "patterns": [{"pattern":"","exampleFromSs":"","indoNote":""}],
  "mistakesDetected": [{"wrongText":"","correctText":"","reason":"","grammarTag":"","priorityWord":""}],
  "words": [{"word":"","meaning":"","ipa":"","example":"","exampleTranslation":"","grammarTag":"","notes":"","fromMistake":false,"autoSelected":true}]
}`;
}

export function buildIndoToEnglishTranslatePrompt(params: {
  text: string;
  targetLang: string;
  nativeLang: string;
  cefrLevel: string;
}): string {
  return `You are a native American ${params.targetLang} speaker fluent in everyday casual ${params.nativeLang} (learner level: ${params.cefrLevel}).

USER INPUT:
"${params.text}"

TASK:
1. Detect "inputMode":
   - "indo_to_en" if input is in Indonesian or mixed Indo-English.
   - "en_polish" if input is already in English (even with grammar mistakes).
2. Translate or polish the user's input into 100% natural, idiomatic spoken ${params.targetLang} ("naturalEnglish").
   - NEVER translate literally word-for-word from Indonesian (e.g. never write awkward phrases like "directly in front of people" or "shy to speak").
   - Write "indonesianMeaning" in natural everyday Indonesian (not stiff machine Indonesian).
   - Provide "ipa" for the key phrase (or "" if the sentence is long), "grammarTag" (2–3 words), and "shortNote" (1 concise casual Indonesian tip).
3. Provide 2–3 distinct "variations" that are slightly different in wording/tone ("Lebih santai", "Lebih sopan", "Lebih singkat") — all 100% grammatical native English with natural Indonesian meanings.
4. Extract 1–2 useful "keyPhrases" from naturalEnglish: {"phrase", "meaning", "ipa"}.

Return STRICT JSON only (no markdown fences):
{
  "inputMode": "indo_to_en",
  "naturalEnglish": "",
  "indonesianMeaning": "",
  "ipa": "",
  "shortNote": "",
  "grammarTag": "",
  "variations": [
    {"style": "Lebih santai", "english": "", "indonesian": ""},
    {"style": "Lebih sopan", "english": "", "indonesian": ""},
    {"style": "Lebih singkat", "english": "", "indonesian": ""}
  ],
  "keyPhrases": [
    {"phrase": "", "meaning": "", "ipa": ""}
  ]
}`;
}

export function buildInteractiveDialogPrompt(params: {
  text: string;
  history: Array<{ userEnglish: string; partnerEnglish: string }>;
  targetLang: string;
  nativeLang: string;
  cefrLevel: string;
}): string {
  const recent = params.history.slice(-8);
  const lastPartnerLine =
    recent.length > 0 ? recent[recent.length - 1].partnerEnglish : '';

  const historyBlock =
    recent.length > 0
      ? recent
          .map(
            (turn, idx) =>
              `Turn ${idx + 1}:\n- User: "${turn.userEnglish}"\n- Friend: "${turn.partnerEnglish}"`
          )
          .join('\n')
      : '(Start of conversation — no prior turns yet.)';

  const anchorNote = lastPartnerLine
    ? `IMPORTANT CONTEXT ANCHOR: Friend just said/asked: "${lastPartnerLine}". The User's new message below is a DIRECT reply to that.`
    : `IMPORTANT CONTEXT ANCHOR: This is the opening message of a casual 2-person conversation.`;

  return `You are a native American ${params.targetLang} speaker fluent in casual ${params.nativeLang} (learner level: ${params.cefrLevel}).
You perform TWO strictly separated roles in one JSON response:

CONVERSATION SO FAR:
${historyBlock}

${anchorNote}

USER'S NEW MESSAGE (Indonesian, mixed, or rough English):
"${params.text}"

ROLE 1 — USER'S ENGLISH LINE ("naturalEnglish" + "variations"):
- Detect "inputMode": "indo_to_en" if Indonesian/mixed, "en_polish" if already English.
- Convert ONLY the exact meaning of USER'S NEW MESSAGE ("${params.text}") into natural spoken ${params.targetLang} ("naturalEnglish") that fits right after Friend's last line.
- Do NOT add extra ideas the user didn't say, and do NOT jump ahead in the conversation!
- NEVER translate literally word-for-word from Indonesian; every English option must sound 100% native and grammatical.
- "indonesianMeaning" & "variations[].indonesian": casual everyday Indonesian (never robotic).
- "correctionTip": ONLY if inputMode === "en_polish" AND there is a real grammar/naturalness fix worth noting, give 1 short friendly Indonesian tip highlighting AT MOST ONE meaningful fix. Do NOT nitpick valid casual phrasing or invent generic praise! If inputMode === "indo_to_en", OR if the user's English is already natural, set "correctionTip" to "" or null.
- "variations": 2 natural alternatives ("Lebih santai", "Lebih singkat") that say the SAME thing as the user's message with slightly different wording.
- "keyPhrases": 1–2 useful idioms/phrases from naturalEnglish: {"phrase", "meaning", "ipa"}.

ROLE 2 — FRIEND'S REPLY ("partnerReply" + "isClosing"):
- Respond like a real, warm close friend talking directly to the user's new line ("naturalEnglish").
- STAY STRICTLY ON THIS EXACT MOMENT of the conversation — react directly to what the user just said, do NOT skip ahead or repeat an earlier question!
- NEVER break character or mention "this chat", "safe space", "practice English", or "AI".
- AVOID ROBOTIC TEMPLATES: Never repeat a rigid "praise → correction → question" formula every turn. Vary your tone naturally (empathy, brief personal reaction, light humor, or relatable comment).
- NATURAL WRAP-UP RULE: If the user is saying goodbye, thanking to wrap up, or ending the chat (e.g. "makasih ya", "udah dulu ya", "duluan ya", "sampai ketemu", "bye", "see you", "gotta go"), set "isClosing": true and give a warm, natural goodbye WITHOUT asking a new question!
- Otherwise, set "isClosing": false, keep "partnerReply.english" concise and conversational (1–2 sentences, max ~28 words). Ask at most 1 light, focused follow-up question ONLY when it genuinely fits — it is totally fine to end with a warm, relatable comment that naturally invites the user to reply without forcing a question every turn.
- "partnerReply.indonesian": casual, natural Indonesian translation of "partnerReply.english".

Return STRICT JSON only (no markdown fences):
{
  "inputMode": "indo_to_en",
  "naturalEnglish": "",
  "indonesianMeaning": "",
  "ipa": "",
  "shortNote": "",
  "correctionTip": "",
  "grammarTag": "",
  "isClosing": false,
  "variations": [
    {"style": "Lebih santai", "english": "", "indonesian": ""},
    {"style": "Lebih singkat", "english": "", "indonesian": ""}
  ],
  "keyPhrases": [
    {"phrase": "", "meaning": "", "ipa": ""}
  ],
  "partnerReply": {
    "english": "",
    "indonesian": ""
  }
}`;
}
