// My Agent - rule-based assistant brain.
//
// Answers ONLY from the built-in knowledge below and the admin-managed
// knowledge base passed in as ctx.knowledge (rows: { question, answer }).
// Anything it does not know, it says so honestly instead of inventing.
//
// The app's whole UI is English, but chat answers come back in the same
// language the user wrote in: Urdu script, Roman Urdu, or English.
// detectLang() decides which one; every canned answer exists in all
// three. When the brain does not know the answer it returns
// fallback: true, so the client can ask Gemini (the real AI) instead.
//
// Pure function, safe to require in Node for tests:
//   const { answerFor } = require('./brain');
//   answerFor('token kya hai', { settings, knowledge, wa })
// Returns { text, wa: true|false, fallback?: true }.

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[?؟!.,:;'"()\[\]{}<>/-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Word-boundary match: "der" must not match inside "order".
function has(text, word) {
  if (!word) return false;
  const esc = String(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|\\s)' + esc + '($|\\s)').test(text);
}

function hasAny(text, words) {
  return words.some((w) => has(text, w));
}

// Which language did the user write in?
// Urdu script wins first; then distinctly Roman-Urdu words; else English.
const ROMAN_MARKERS = [
  'kya', 'kia', 'hai', 'hain', 'mujhe', 'mera', 'meri', 'mere',
  'karo', 'karna', 'batao', 'bata', 'kaise', 'kese', 'chahiye',
  'banao', 'banaye', 'sunao', 'suno', 'awaz', 'tasveer', 'nahin', 'nahi',
  'kyun', 'kahan', 'kab', 'kaun', 'aap', 'tum', 'apna', 'apni',
  'theek', 'acha', 'hoon', 'hun', 'gaya', 'gayi', 'raha', 'rahi',
  'kar', 'de', 'lo', 'ja', 'aa', 'se', 'ko', 'ki', 'ka', 'ke',
  'aur', 'ya', 'phir', 'abhi', 'jald', 'ye', 'woh', 'yeh', 'wo',
  'kaisa', 'kaisi', 'kitna', 'kitne', 'kis', 'naam',
  'salam', 'aoa', 'assalam', 'salaam', 'adaab', 'shukriya',
  'jazakallah', 'allah', 'hafiz', 'khuda', 'meharbani', 'madad',
];

function detectLang(q) {
  if (/[\u0600-\u06FF]/.test(q)) return 'ur';
  if (hasAny(q, ROMAN_MARKERS)) return 'roman';
  return 'en';
}

// Pick the answer in the user's language.
function pick(lang, texts) {
  return texts[lang] || texts.en;
}

const GREETINGS = ['salam', 'aoa', 'assalam', 'hello', 'hi', 'hey', 'salaam', 'adaab', 'سلام', 'السلام علیکم', 'آداب'];

function builtIn(q, ctx) {
  const s = ctx.settings || {};
  const lang = detectLang(q);
  const agent = s.agent_name || 'My Agent';

  // Greeting
  if (hasAny(q, GREETINGS) || has(q, 'good morning') || has(q, 'good evening')) {
    const name = ctx.user_name ? ', ' + ctx.user_name : '';
    return {
      text: pick(lang, {
        en: 'Hello' + name + "! I'm " + agent + '. Ask me anything — Muse AI, video, tokens, or any other question.',
        roman: 'Wa Alaikum Assalam' + name + '! Main ' + agent + ' hoon. Mujh se kuch bhi poochho — Muse AI, video, token, ya koi aur sawal.',
        ur: 'وعلیکم السلام' + name + '! میں ' + agent + ' ہوں۔ مجھ سے کچھ بھی پوچھو — میوز اے آئی، ویڈیو، ٹوکن، یا کوئی اور سوال۔',
      }),
      wa: false,
    };
  }

  // Identity
  if (hasAny(q, ['tum kaun', 'aap kaun', 'who are you', 'tera naam', 'apna naam', 'your name', 'my agent', 'تم کون', 'آپ کون', 'تمہارا نام', 'آپ کا نام'])) {
    return {
      text: pick(lang, {
        en: "I'm " + agent + " — your personal AI assistant. I answer questions, explain Muse AI, and remember you. I'm an auto-helper, not a human.",
        roman: 'Main ' + agent + ' hoon — aap ka personal AI assistant. Main sawalon ke jawab deta hoon, Muse AI ke baare mein samjhata hoon, aur aap ko yaad rakhta hoon. Main aik auto-helper hoon, insaan nahi.',
        ur: 'میں ' + agent + ' ہوں — آپ کا ذاتی اے آئی اسسٹنٹ۔ میں سوالوں کے جواب دیتا ہوں، میوز اے آئی کے بارے میں سمجھاتا ہوں، اور آپ کو یاد رکھتا ہوں۔ میں ایک آٹو ہیلپر ہوں، انسان نہیں۔',
      }),
      wa: false,
    };
  }

  // Thanks
  if (hasAny(q, ['shukriya', 'thanks', 'thank you', 'jazakallah', 'meharbani', 'شکریہ', 'جزاک اللہ', 'مہربانی'])) {
    return {
      text: pick(lang, {
        en: "You're welcome! Ask me anything else.",
        roman: 'Khush amdeed! Aur kuch poochna ho to batao.',
        ur: 'خوش آمدید! اور کچھ پوچھنا ہو تو بتاؤ۔',
      }),
      wa: false,
    };
  }

  // Bye
  if (hasAny(q, ['allah hafiz', 'bye', 'goodbye', 'khuda hafiz', 'chalo bye', 'اللہ حافظ', 'خدا حافظ'])) {
    return {
      text: pick(lang, {
        en: 'Goodbye! See you again.',
        roman: 'Allah Hafiz! Phir milte hain.',
        ur: 'اللہ حافظ! پھر ملتے ہیں۔',
      }),
      wa: false,
    };
  }

  // Help / what can you do
  if (hasAny(q, ['madad', 'help', 'kya kar sakte', 'kya kya', 'kia kar', 'kia kr', 'what can you do', 'مدد', 'کیا کر سکتے ہو'])) {
    return {
      text: pick(lang, {
        en: 'I can do this:\n- Answer questions (what I don\'t know, I ask the AI)\n- Make a photo (tap 🖼️)\n- Make a video prompt (tap 🎬)\n- Browse the web with my own browser (tap 🌐 Browser)\n- Read answers aloud (tap 🔊 Listen) and talk by voice (tap 🎤)\n- Explain Muse AI — account, tokens, video, voice\n- Remember you\nJust write your question!',
        roman: 'Main ye kar sakta hoon:\n- Sawalon ke jawab dena (jo nahi janta, AI se poochh kar batata hoon)\n- Photo banana (🖼️ dabao)\n- Video ka prompt banana (🎬 dabao)\n- Apne browser se web dekhna (🌐 Browser dabao)\n- Voice mein jawab sunana (🔊 Suno dabao) aur bol kar baat karna (🎤 dabao)\n- Muse AI ke baare mein samjhana — account, token, video, voice\n- Aap ko yaad rakhna\nBas sawal likho!',
        ur: 'میں یہ کر سکتا ہوں:\n- سوالوں کے جواب دینا (جو نہیں جانتا، اے آئی سے پوچھ کر بتاتا ہوں)\n- تصویر بنانا (🖼️ دباؤ)\n- ویڈیو کا پرامپٹ بنانا (🎬 دباؤ)\n- اپنے براؤزر سے ویب دیکھنا (🌐 براؤزر دباؤ)\n- جواب آواز میں سنانا (🔊 سنو دباؤ) اور بول کر بات کرنا (🎤 دباؤ)\n- میوز اے آئی کے بارے میں سمجھانا — اکاؤنٹ، ٹوکن، ویڈیو، آواز\n- آپ کو یاد رکھنا\nبس سوال لکھو!',
      }),
      wa: false,
    };
  }

  // Muse AI - what is it
  if (hasAny(q, ['muse ai', 'muse kya', 'muse kia', 'meta ai', 'میوز اے آئی', 'میوز', 'میٹا اے آئی'])) {
    if (hasAny(q, ['account', 'banaye', 'banayein', 'banane', 'create', 'signup', 'sign up', 'join', 'اکاؤنٹ', 'بنانے', 'بناؤ', 'بنائیں'])) {
      return {
        text: pick(lang, {
          en: 'To create a Muse AI account:\n1. Open muse.ai\n2. Enter your email or phone number, tap Continue\n3. Enter the code you receive\n4. Write your name and date of birth\n5. Complete the age check (18+)\n6. Name your assistant, then start chatting!\nIn Pakistan Muse is officially on the waitlist, and new accounts get an 18+ age check.',
          roman: 'Muse AI account banane ke liye:\n1. muse.ai kholo\n2. Email ya phone number daalo, Continue dabao\n3. Code aayega, woh daalo\n4. Naam aur date of birth likho\n5. Age check (18+) poora karo\n6. Apne assistant ka naam rakho, phir chat shuru!\nPakistan mein Muse officially waitlist par hai, aur naye account par 18+ age check aata hai.',
          ur: 'میوز اے آئی اکاؤنٹ بنانے کے لیے:\n1. muse.ai کھولو\n2. ای میل یا فون نمبر ڈالو، جاری رکھیں دباؤ\n3. جو کوڈ آئے، وہ ڈالو\n4. نام اور تاریخ پیدائش لکھو\n5. عمر کی جانچ (18+) مکمل کرو\n6. اپنے اسسٹنٹ کا نام رکھو، پھر چیٹ شروع!\nپاکستان میں میوز باضابطہ طور پر ویٹ لسٹ پر ہے، اور نئے اکاؤنٹ پر 18+ عمر کی جانچ آتی ہے۔',
        }),
        wa: false,
      };
    }
    return {
      text: pick(lang, {
        en: "Muse AI is Meta's personal AI assistant. It chats, remembers you, connects to your apps, works in the background, makes images and videos, and talks by voice too. Website: muse.ai. There is a free plan too.",
        roman: 'Muse AI Meta ka personal AI assistant hai. Ye chat karta hai, tumhe yaad rakhta hai, tumhare apps se connect hota hai, background mein kaam karta hai, images aur videos banata hai, aur voice se bhi baat karta hai. Website: muse.ai. Free plan bhi hai.',
        ur: 'میوز اے آئی میٹا کا ذاتی اے آئی اسسٹنٹ ہے۔ یہ چیٹ کرتا ہے، آپ کو یاد رکھتا ہے، آپ کی ایپس سے جڑتا ہے، پس منظر میں کام کرتا ہے، تصویریں اور ویڈیوز بناتا ہے، اور آواز سے بھی بات کرتا ہے۔ ویب سائٹ: muse.ai۔ مفت پلان بھی ہے۔',
      }),
      wa: false,
    };
  }

  // Tokens
  if (hasAny(q, ['token', 'tokens', 'redeem', 'code', 'ٹوکن', 'ریڈیم', 'کوڈ'])) {
    return {
      text: pick(lang, {
        en: "Tokens are My Agent's currency — every user starts with 100 tokens. Redeem a friend's invite code and you BOTH get +100 tokens (within 48 hours of creating the account). To see your code and balance, open ⚙️ Settings → Invite & Redeem above. Never share your password or code with anyone.",
        roman: 'Token My Agent ki currency hai — har user ko shuru mein 100 tokens milte hain. Dost ka invite code redeem karo to dono ko +100 tokens milte hain (account banane ke 48 ghante ke andar). Apna code aur balance dekhne ke liye upar ⚙️ Settings → Invite & Redeem kholo. Password ya code kabhi kisi ko mat do.',
        ur: 'ٹوکن مائی ایجنٹ کی کرنسی ہے — ہر صارف کو شروع میں 100 ٹوکن ملتے ہیں۔ دوست کا انوائٹ کوڈ استعمال کرو تو دونوں کو +100 ٹوکن ملتے ہیں (اکاؤنٹ بنانے کے 48 گھنٹے کے اندر)۔ اپنا کوڈ اور بیلنس دیکھنے کے لیے اوپر ⚙️ سیٹنگز → انوائٹ اور ریڈیم کھولو۔ اپنا پاس ورڈ یا کوڈ کبھی کسی کو مت دو۔',
      }),
      wa: false,
    };
  }

  // Photo / image — 🖼️ button se Gemini photo banata hai.
  if (hasAny(q, ['photo', 'image', 'tasveer', 'pic', 'picture', 'images', 'photos', 'تصویر', 'فوٹو'])) {
    return {
      text: pick(lang, {
        en: 'To make a photo, tap 🖼️ below, then write what kind of photo you want — like "a house by the sea".',
        roman: 'Photo banane ke liye neeche 🖼️ dabao, phir likho kaisi photo chahiye — jaise "samundar kinare ghar".',
        ur: 'تصویر بنانے کے لیے نیچے 🖼️ دباؤ، پھر لکھو کیسی تصویر چاہیے — جیسے "سمندر کنارے گھر"۔',
      }),
      wa: false,
    };
  }

  // Video
  if (hasAny(q, ['video', 'clip', 'reel', 'short', 'ویڈیو', 'کلپ', 'ریل'])) {
    return {
      text: pick(lang, {
        en: "Tap the 🎬 Video button below and write what video you want — I will write the exact prompt, then you make it free in Google Flow (one clip is 8 seconds, one scene). The app itself cannot render video.",
        roman: 'Neeche 🎬 Video wala button dabao aur likho kaisi video chahiye — main exact prompt likh doon ga, phir Google Flow mein muft video ban jaye gi (aik clip 8 second, aik scene). App khud video nahi banata.',
        ur: 'نیچے 🎬 ویڈیو والا بٹن دباؤ اور لکھو کیسی ویڈیو چاہیے — میں صحیح پرامپٹ لکھ دوں گا، پھر گوگل فلو میں مفت ویڈیو بن جائے گی (ایک کلپ 8 سیکنڈ، ایک سین)۔ ایپ خود ویڈیو نہیں بناتی۔',
      }),
      wa: false,
    };
  }

  // Browser — My Agent Browser
  if (hasAny(q, ['browser', 'browse', 'search', 'web', 'internet', 'google', 'براؤزر', 'تلاش', 'سرچ'])) {
    return {
      text: pick(lang, {
        en: "My Agent has its own browser — tap 🌐 Browser above. Write a topic or paste a link, and the agent opens the page and tells you what it says. You can also ask questions about the page.",
        roman: 'My Agent ka apna browser hai — upar 🌐 Browser dabao. Koi topic likho ya link paste karo, agent page khol kar bataye ga us mein kya likha hai. Page ke baare mein sawal bhi poochh sakte ho.',
        ur: 'مائی ایجنٹ کا اپنا براؤزر ہے — اوپر 🌐 براؤزر دباؤ۔ کوئی موضوع لکھو یا لنک پیسٹ کرو، ایجنٹ صفحہ کھول کر بتائے گا اس میں کیا لکھا ہے۔ صفحے کے بارے میں سوال بھی پوچھ سکتے ہو۔',
      }),
      wa: false,
    };
  }

  // Voice
  if (hasAny(q, ['voice', 'awaz', 'bol', 'audio', 'sound', 'speak', 'listen', 'hear', 'آواز', 'بول', 'آڈیو', 'سنو', 'سناؤ'])) {
    return {
      text: pick(lang, {
        en: 'Two ways to use voice: to hear an answer, tap 🔊 Listen next to the message, and to talk by voice, tap 🎤 below.',
        roman: 'Voice ke do tareeqe hain: jawab sunne ke liye message ke saath 🔊 Suno dabao, aur bol kar baat karne ke liye neeche 🎤 dabao.',
        ur: 'آواز کے دو طریقے ہیں: جواب سننے کے لیے میسج کے ساتھ 🔊 سنو دباؤ، اور بول کر بات کرنے کے لیے نیچے 🎤 دباؤ۔',
      }),
      wa: false,
    };
  }

  return null;
}

// Words that carry no meaning on their own — they must never decide a match.
// (The old scorer let one shared word like "kya" win the whole row, so an
// unrelated question got the Muse AI answer back.)
const STOPWORDS = new Set([
  'kya', 'kia', 'hai', 'hain', 'ka', 'ki', 'ke', 'ko', 'se', 'mein', 'main',
  'mera', 'meri', 'mere', 'mujhe', 'aap', 'tum', 'ye', 'yeh', 'woh', 'wo',
  'aur', 'ya', 'phir', 'abhi', 'aaj', 'kal', 'kab', 'kahan', 'kaun', 'kyun',
  'kaisa', 'kaisi', 'kitna', 'kitne', 'kis', 'batao', 'bata', 'karo', 'karna',
  'kar', 'de', 'lo', 'ja', 'aa', 'ho', 'hoon', 'hun', 'raha', 'rahi', 'gaya',
  'gayi', 'chahiye', 'kaise', 'kese', 'nahin', 'nahi', 'banao', 'banaye',
  'sunao', 'suno', 'the', 'is', 'are', 'was', 'were', 'what', 'how', 'when',
  'where', 'who', 'why', 'a', 'an', 'in', 'on', 'of', 'to', 'for', 'my',
  'your', 'me', 'i', 'it', 'this', 'that', 'do', 'does', 'did', 'can',
  'could', 'should', 'will', 'would', 'please', 'tell', 'give', 'make',
]);

function knowledgeMatch(q, knowledge) {
  if (!knowledge || knowledge.length === 0) return null;
  const qWords = norm(q).split(' ').filter((w) => w.length > 2 && !STOPWORDS.has(w));
  if (qWords.length === 0) return null;
  let best = null;
  let bestScore = 0;
  for (const row of knowledge) {
    const hay = norm(row.question + ' ' + row.answer);
    const qn = norm(row.question);
    let score = 0;
    let inQuestion = 0;
    for (const w of qWords) {
      if (has(hay, w)) score += 1;
      // A direct question-word hit counts double.
      if (has(qn, w)) { score += 1; inQuestion += 1; }
    }
    if (inQuestion > 0 && score > bestScore) {
      bestScore = score;
      best = row;
    }
  }
  // Needs at least two real content words (one of them in the row's question),
  // so a single shared word like "kya" can never win.
  if (best && bestScore >= 3) return best.answer;
  return null;
}

function answerFor(message, ctx) {
  const q = norm(message);
  if (!q) return { text: 'Please write a message first.', wa: false };

  const lang = detectLang(q);

  // Memory (Muse jaisa nizam): the user tells their name once, the agent
  // remembers it and uses it afterwards. Returns a `remember` action the
  // server stores.
  const nameMatch =
    q.match(/mera naam ([a-zA-Z\u0600-\u06FF][a-zA-Z\u0600-\u06FF ]{1,30}) hai/) ||
    q.match(/my name is ([a-zA-Z][a-zA-Z ]{1,30})/) ||
    q.match(/mujhe ([a-zA-Z\u0600-\u06FF][a-zA-Z\u0600-\u06FF ]{1,30}) kaho/) ||
    q.match(/میرا نام ([\u0600-\u06FF ]{1,30}) ہے/) ||
    q.match(/مجھے ([\u0600-\u06FF ]{1,30}) کہو/);
  if (nameMatch) {
    const name = nameMatch[1].trim().replace(/\s+/g, ' ');
    const nice = name.charAt(0).toUpperCase() + name.slice(1);
    return {
      text: pick(lang, {
        en: 'OK ' + nice + ", remembered — I'll call you " + nice + ' from now on.',
        roman: 'Theek hai ' + nice + ', yaad rakh liya — ab se tumhe ' + nice + ' kahoon ga.',
        ur: 'ٹھیک ہے ' + nice + '، یاد رکھ لیا — اب سے تمہیں ' + nice + ' کہوں گا۔',
      }),
      remember: { key: 'name', value: nice },
      wa: false,
    };
  }

  const fromBuiltIn = builtIn(q, ctx || {});
  if (fromBuiltIn) return fromBuiltIn;

  const fromKnowledge = knowledgeMatch(q, (ctx && ctx.knowledge) || []);
  if (fromKnowledge) return { text: fromKnowledge, wa: false };

  return {
    text: pick(lang, {
      en: "I don't know this yet — I'm still learning, and I'll be able to answer this soon too.",
      roman: 'Ye main abhi nahi janta — main seekh raha hoon, jald is ka jawab bhi de doon ga.',
      ur: 'یہ میں ابھی نہیں جانتا — میں سیکھ رہا ہوں، جلد اس کا جواب بھی دے دوں گا۔',
    }),
    wa: false,
    fallback: true,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { answerFor, norm, detectLang };
}
