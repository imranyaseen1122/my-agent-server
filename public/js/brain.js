// My Agent - rule-based assistant brain.
//
// Answers ONLY from the built-in knowledge below and the admin-managed
// knowledge base passed in as ctx.knowledge (rows: { question, answer }).
// Anything it does not know, it says so honestly instead of inventing.
//
// Pure function, safe to require in Node for tests:
//   const { answerFor } = require('./brain');
//   answerFor('token kya hai', { settings, knowledge, wa })
// Returns { text, wa: true|false }.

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

const GREETINGS = ['salam', 'aoa', 'assalam', 'hello', 'hi', 'hey', 'salaam', 'adaab'];

function builtIn(q, ctx) {
  const s = ctx.settings || {};
  const wa = ctx.wa || '';

  // Greeting
  if (hasAny(q, GREETINGS) || has(q, 'good morning') || has(q, 'good evening')) {
    const name = ctx.user_name ? ', ' + ctx.user_name : '';
    return {
      text: 'Wa Alaikum Assalam' + name + '! Main ' + (s.agent_name || 'My Agent') + ' hoon. Mujh se kuch bhi poochho — Muse AI, video, token, ya koi aur sawal.',
      wa: false,
    };
  }

  // Identity
  if (hasAny(q, ['tum kaun', 'aap kaun', 'who are you', 'tera naam', 'apna naam', 'my agent'])) {
    return {
      text: 'Main ' + (s.agent_name || 'My Agent') + ' hoon — aap ka personal AI assistant. Main sawalon ke jawab deta hoon, Muse AI ke baare mein samjhata hoon, aur aap ko yaad rakhta hoon. Main aik auto-helper hoon, insaan nahi.',
      wa: false,
    };
  }

  // Thanks
  if (hasAny(q, ['shukriya', 'thanks', 'thank you', 'jazakallah', 'meharbani'])) {
    return { text: 'Khush amdeed! Aur kuch poochna ho to batao.', wa: false };
  }

  // Bye
  if (hasAny(q, ['allah hafiz', 'bye', 'khuda hafiz', 'chalo bye'])) {
    return { text: 'Allah Hafiz! Phir milte hain.', wa: false };
  }

  // Help / what can you do
  if (hasAny(q, ['madad', 'help', 'kya kar sakte', 'kya kya', 'kia kar', 'kia kr'])) {
    return {
      text: 'Main ye kar sakta hoon:\n- Sawalon ke jawab dena (jo nahi janta, AI se poochh kar batata hoon)\n- Photo banana (🖼️ dabao)\n- Voice mein jawab sunana (🔊 Suno dabao) aur bol kar baat karna (🎤 dabao)\n- Muse AI ke baare mein samjhana — account, token, video, voice\n- Aap ko yaad rakhna\nBas sawal likho!',
      wa: false,
    };
  }

  // Muse AI - what is it
  if (hasAny(q, ['muse ai', 'muse kya', 'muse kia', 'meta ai'])) {
    if (hasAny(q, ['account', 'banaye', 'banayein', 'banane', 'create', 'signup', 'sign up', 'join'])) {
      return {
        text: 'Muse AI account banane ke liye:\n1. muse.ai kholo\n2. Email ya phone number daalo, Continue dabao\n3. Code aayega, woh daalo\n4. Naam aur date of birth likho\n5. Age check (18+) poora karo\n6. Apne assistant ka naam rakho, phir chat shuru!\nPakistan mein Muse officially waitlist par hai, aur naye account par 18+ age check aata hai.',
        wa: false,
      };
    }
    return {
      text: 'Muse AI Meta ka personal AI assistant hai. Ye chat karta hai, tumhe yaad rakhta hai, tumhare apps se connect hota hai, background mein kaam karta hai, images aur videos banata hai, aur voice se bhi baat karta hai. Website: muse.ai. Free plan bhi hai.',
      wa: false,
    };
  }

  // Tokens
  if (hasAny(q, ['token', 'tokens', 'redeem', 'code'])) {
    return {
      text: 'Token My Agent ki currency hai — har user ko shuru mein 100 tokens milte hain. Dost ka invite code redeem karo to dono ko +100 tokens milte hain (account banane ke 48 ghante ke andar). Apna code aur balance dekhne ke liye upar ⚙️ Settings → Invite & Redeem kholo. Password ya code kabhi kisi ko mat do.',
      wa: false,
    };
  }

  // Photo / image banana — 🖼️ button se Gemini photo banata hai.
  if (hasAny(q, ['photo', 'image', 'tasveer', 'pic', 'picture', 'images', 'photos'])) {
    return {
      text: 'Photo banane ke liye neeche 🖼️ dabao, phir likho kaisi photo chahiye — jaise "samundar kinare ghar".',
      wa: false,
    };
  }

  // Video
  if (hasAny(q, ['video', 'clip', 'reel', 'short'])) {
    return {
      text: 'My Agent khud video nahi banata — lekin video aise banti hai: prompt likho — jaise "aik aadmi chai bana raha hai" — AI aik scene ki chhoti clip banata hai (aik clip 8 second ki). Apni photo se bhi video banti hai. Music/audio alag se lagta hai.',
      wa: false,
    };
  }

  // Voice
  if (hasAny(q, ['voice', 'awaz', 'bol', 'audio', 'sound'])) {
    return {
      text: 'Voice ke do tareeqe hain: jawab sunne ke liye message ke saath 🔊 Suno dabao, aur bol kar baat karne ke liye neeche 🎤 dabao.',
      wa: false,
    };
  }

  return null;
}

function knowledgeMatch(q, knowledge) {
  if (!knowledge || knowledge.length === 0) return null;
  const qWords = norm(q).split(' ').filter((w) => w.length > 2);
  let best = null;
  let bestScore = 0;
  for (const row of knowledge) {
    const hay = norm(row.question + ' ' + row.answer);
    let score = 0;
    for (const w of qWords) {
      if (has(hay, w)) score += 1;
    }
    // A direct question-word hit counts double.
    const qn = norm(row.question);
    for (const w of qWords) {
      if (has(qn, w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = row;
    }
  }
  if (best && bestScore >= 2) return best.answer;
  return null;
}

function answerFor(message, ctx) {
  const q = norm(message);
  if (!q) return { text: 'Please write a message first.', wa: false };

  // Memory (Muse jaisa nizam): the user tells their name once, the agent
  // remembers it and uses it afterwards. Returns a `remember` action the
  // server stores.
  const nameMatch =
    q.match(/mera naam ([a-zA-Z\u0600-\u06FF][a-zA-Z\u0600-\u06FF ]{1,30}) hai/) ||
    q.match(/my name is ([a-zA-Z][a-zA-Z ]{1,30})/) ||
    q.match(/mujhe ([a-zA-Z\u0600-\u06FF][a-zA-Z\u0600-\u06FF ]{1,30}) kaho/);
  if (nameMatch) {
    const name = nameMatch[1].trim().replace(/\s+/g, ' ');
    const nice = name.charAt(0).toUpperCase() + name.slice(1);
    return {
      text: 'Theek hai ' + nice + ', yaad rakh liya — ab se tumhe ' + nice + ' kahoon ga.',
      remember: { key: 'name', value: nice },
      wa: false,
    };
  }

  const fromBuiltIn = builtIn(q, ctx || {});
  if (fromBuiltIn) return fromBuiltIn;

  const fromKnowledge = knowledgeMatch(q, (ctx && ctx.knowledge) || []);
  if (fromKnowledge) return { text: fromKnowledge, wa: false };

  return {
    text: 'Ye main abhi nahi janta — main seekh raha hoon, jald is ka jawab bhi de doon ga.',
    wa: false,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { answerFor, norm };
}
