// My Agent - rule-based assistant brain.
//
// Answers ONLY from the built-in knowledge below and the admin-managed
// knowledge base passed in as ctx.knowledge (rows: { question, answer }).
// Anything it does not know hands off to WhatsApp instead of inventing.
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
      text: 'Wa Alaikum Assalam' + name + '! Main ' + (s.agent_name || 'My Agent') + ' hoon. Mujh se kuch bhi poochho — store, Muse AI, video, token, ya koi aur sawal.',
      wa: false,
    };
  }

  // Identity
  if (hasAny(q, ['tum kaun', 'aap kaun', 'who are you', 'tera naam', 'apna naam', 'my agent'])) {
    return {
      text: 'Main ' + (s.agent_name || 'My Agent') + ' hoon — Imran ka personal assistant. Main sawalon ke jawab deta hoon, store ke baare mein batata hoon, aur Muse AI ke baare mein samjhata hoon. Main aik auto-helper hoon, insaan nahi.',
      wa: false,
    };
  }

  // Talk to Imran / human
  if (
    hasAny(q, ['imran', 'insan', 'human', 'banda', 'call', 'number', 'rabta', 'baat karni', 'owner', 'malik', 'aadmi']) ||
    has(q, 'rabta karao')
  ) {
    return {
      text: 'Imran se baat karni hai to WhatsApp par message karein — woh jaldi jawab denge.',
      wa: true,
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
      text: 'Main ye kar sakta hoon:\n- Store (Ronaq Deals) ki price, delivery aur payment batana\n- Ronaq Digital ki services batana\n- Muse AI ke baare mein samjhana — account, token, video, voice\n- Imran se rabta karwana (WhatsApp)\nBas sawal likho!',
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

  // Photo / image banana — My Agent mein abhi nahi hai (saaf jawab).
  if (hasAny(q, ['photo', 'image', 'tasveer', 'pic', 'picture', 'images', 'photos'])) {
    return {
      text: 'My Agent abhi photo nahi bana sakta — ye feature is app mein nahi hai. Photo ya video banwani ho to Imran se WhatsApp par rabta karein — woh video editor hain, woh bana denge.',
      wa: true,
    };
  }

  // Video
  if (hasAny(q, ['video', 'clip', 'reel', 'short'])) {
    return {
      text: 'My Agent khud video nahi banata — lekin video aise banti hai: prompt likho — jaise "aik aadmi chai bana raha hai" — AI aik scene ki chhoti clip banata hai (aik clip 8 second ki). Apni photo se bhi video banti hai. Music/audio alag se lagta hai. Video banwani ho to Imran se WhatsApp par rabta karein — woh video editor hain.',
      wa: true,
    };
  }

  // Voice
  if (hasAny(q, ['voice', 'awaz', 'bol', 'audio', 'sound'])) {
    return {
      text: 'Voice ke do tareeqe hain: mic dabao aur bol kar baat karo, ya AI ki awaz mein jawab suno. Video mein asli awaz tumhari apni recording hoti hai — phone par record karo, phir video par lagao.',
      wa: false,
    };
  }

  // Delivery / payment / price / order — asked on their own, without the
  // word "store" (e.g. "delivery charges kitne hain").
  if (hasAny(q, ['delivery', 'parcel', 'charges'])) {
    return {
      text: 'Rs 5,000 ya zyada ka order ho to delivery FREE hai. Is se kam par delivery charges Rs 200 hain. Delivery poore Pakistan mein hoti hai.',
      wa: false,
    };
  }
  if (hasAny(q, ['payment', 'pay', 'cod', 'jazzcash', 'easypaisa', 'paisa'])) {
    return {
      text: 'Payment: Cash on Delivery (COD) available hai. JazzCash / Easypaisa se bhi pay kar sakte hain — number WhatsApp par milega.',
      wa: false,
    };
  }
  if (hasAny(q, ['order', 'kharid', 'buy', 'mangwana'])) {
    return {
      text: 'Order karne ke liye store par product par "Add to Cart" dabao, phir cart se WhatsApp par order bhejo. Ya seedha WhatsApp par product ka naam likh kar order do. Store: ' + (s.store_deals_url || 'https://ronaq-deals.vercel.app'),
      wa: false,
    };
  }
  if (hasAny(q, ['price', 'qeemat', 'rate'])) {
    return {
      text: 'Ronaq Deals par 76 products hain — qeematein Rs 240 se Rs 8,820 tak. Product ka naam likho, main uski price bata doon ga.',
      wa: false,
    };
  }

  // Ronaq Deals store
  if (hasAny(q, ['ronaq deals', 'deals', 'store', 'dukkan', 'shop', 'shopping'])) {
    if (hasAny(q, ['price', 'qeemat', 'rate', 'kitne', 'kya hai'])) {
      return {
        text: 'Ronaq Deals par 76 products hain — qeematein Rs 240 se Rs 8,820 tak. Product ka naam likho, main uski price bata doon ga. Example: Earbuds Rs 923, Smart Watch Rs 2,100.',
        wa: false,
      };
    }
    if (hasAny(q, ['delivery', 'parcel', 'kab aye', 'kab aaye', 'charges'])) {
      return {
        text: 'Rs 5,000 ya zyada ka order ho to delivery FREE hai. Is se kam par delivery charges Rs 200 hain. Delivery poore Pakistan mein hoti hai.',
        wa: false,
      };
    }
    if (hasAny(q, ['payment', 'pay', 'cod', 'jazzcash', 'easypaisa', 'paisa'])) {
      return {
        text: 'Payment: Cash on Delivery (COD) available hai. JazzCash / Easypaisa se bhi pay kar sakte hain — number WhatsApp par milega.',
        wa: false,
      };
    }
    if (hasAny(q, ['order', 'kharid', 'buy', 'mangwana'])) {
      return {
        text: 'Order karne ke liye store par product par "Add to Cart" dabao, phir cart se WhatsApp par order bhejo. Ya seedha WhatsApp par product ka naam likh kar order do. Store: ' + (s.store_deals_url || 'https://ronaq-deals.vercel.app'),
        wa: false,
      };
    }
    return {
      text: 'Ronaq Deals Imran ka online store hai — 76 products, Electronics, Fashion, Home & Kitchen, Beauty, Mobile Accessories aur bohat kuch. COD available hai, Rs 5,000+ par delivery FREE. Store: ' + (s.store_deals_url || 'https://ronaq-deals.vercel.app'),
      wa: false,
    };
  }

  // Ronaq Digital services
  if (hasAny(q, ['digital', 'service', 'services', 'editing', 'logo', 'design', 'tiktok account'])) {
    return {
      text: 'Ronaq Digital par 15 services hain: Video Editing, Logo Design, Post & Banner Design, TikTok / Facebook / Complete Account Setup, Social Media Management, Premium Account, Digital Marketing Course, TikTok Accounts (UK & all countries), Muse AI Account, Muse AI Tokens, aur Create a New Website. Services ki price WhatsApp par confirm hoti hai. Payment pehle JazzCash / Easypaisa se — COD nahi hai.',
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
    text: 'Ye main abhi nahi janta. Is ke liye Imran se WhatsApp par poochho — woh bata denge.',
    wa: true,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { answerFor, norm };
}
