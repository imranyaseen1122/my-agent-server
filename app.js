// My Agent - Express app: chat with a rule-based assistant brain, plus a
// server-side admin panel (password login). The admin login email is set in
// the ADMIN_EMAIL env var and is NEVER sent to the browser in any response.
//
// The assistant brain lives in public/js/brain.js and answers ONLY from the
// built-in knowledge and the admin-managed knowledge base in the database.
// Anything it does not know, it says so honestly instead of inventing.

require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const { answerFor } = require('./public/js/brain');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || '',
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
});

pool.on('error', (err) => console.error('Database pool error:', err.message));

function dbAvailable() {
  return Boolean(process.env.DATABASE_URL);
}

async function query(text, params) {
  if (!dbAvailable()) {
    const err = new Error('Database is not configured (DATABASE_URL is missing).');
    err.code = 'DB_NOT_CONFIGURED';
    throw err;
  }
  return pool.query(text, params);
}

// One-time migration (idempotent, best effort): tag each chat message with
// who said it, so the admin can see every user's chats separately.
(async function migrateChatClientId() {
  try {
    await query('ALTER TABLE agent_chats ADD COLUMN IF NOT EXISTS client_id TEXT', []);
  } catch (err) {
    console.error('chat client_id migration failed:', err.message);
  }
})();

// One-time cleanup (marker-guarded, best effort): the app no longer mentions
// any store or a personal WhatsApp number — remove the old store settings,
// the old welcome text, and the store knowledge rows from the live database.
(async function cleanupStoreMentions() {
  try {
    const done = await query(
      "SELECT 1 FROM agent_settings WHERE key = 'store_cleanup_done'",
      []
    );
    if (done.rows.length > 0) return;
    await query(
      "DELETE FROM agent_settings WHERE key IN ('store_deals_url', 'store_digital_url', 'whatsapp_number')",
      []
    );
    await query(
      "UPDATE agent_settings SET value = 'Assalam o Alaikum! Main My Agent hoon. Mujh se kuch bhi poochho — Muse AI, video, ya koi aur sawal.' WHERE key = 'welcome_message' AND value LIKE '%store%'",
      []
    );
    await query(
      "DELETE FROM agent_knowledge WHERE question IN ('Ronaq Deals kya hai', 'Delivery charges kitne hain', 'Payment kaise karein', 'Ronaq Digital services kya hain', 'Order kaise karein')",
      []
    );
    await query(
      "INSERT INTO agent_settings (key, value) VALUES ('store_cleanup_done', '1') ON CONFLICT (key) DO NOTHING",
      []
    );
  } catch (err) {
    console.error('store cleanup migration failed:', err.message);
  }
})();

// One-time migration (marker-guarded, best effort): the app's UI is now
// English, so the live welcome message switches to English too.
(async function welcomeEnglishMigration() {
  try {
    const done = await query(
      "SELECT 1 FROM agent_settings WHERE key = 'welcome_en_done'",
      []
    );
    if (done.rows.length > 0) return;
    await query(
      "UPDATE agent_settings SET value = $1 WHERE key = 'welcome_message'",
      ["Hello! I'm My Agent. Ask me anything — Muse AI, video, or any other question."]
    );
    await query(
      "INSERT INTO agent_settings (key, value) VALUES ('welcome_en_done', '1') ON CONFLICT (key) DO NOTHING",
      []
    );
  } catch (err) {
    console.error('welcome English migration failed:', err.message);
  }
})();

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

app.use(express.json({ limit: '512kb' }));
app.use(express.urlencoded({ extended: false, limit: '512kb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// Public chat/settings responses are the same for every visitor, so the edge
// may cache them briefly (60s). Admin endpoints must never use this.
function setPublicCache(res) {
  res.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
}

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET) {
  console.warn('WARNING: SESSION_SECRET is not set. Admin sessions will not survive a restart.');
}

// Sessions live in Postgres so an admin login survives across serverless
// invocations on Vercel. The `session` table is created by db/schema.sql.
const sessionStore = dbAvailable()
  ? new pgSession({ pool, tableName: 'session', createTableIfMissing: false })
  : undefined;
if (sessionStore) {
  sessionStore.on('error', (err) => console.error('Session store error:', err.message));
}

app.use(
  session({
    name: 'myagent_admin',
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: sessionStore,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 12 * 60 * 60 * 1000,
    },
  })
);

// Simple in-memory login rate limit: 8 attempts per IP per 15 minutes.
const loginAttempts = new Map();
function loginRateLimit(req, res, next) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = loginAttempts.get(key) || { count: 0, resetAt: now + 15 * 60 * 1000 };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + 15 * 60 * 1000;
  }
  entry.count += 1;
  loginAttempts.set(key, entry);
  if (entry.count > 8) {
    return res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes and try again.' });
  }
  next();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();

const DEFAULT_SETTINGS = {
  agent_name: 'My Agent',
  welcome_message: "Hello! I'm My Agent. Ask me anything — Muse AI, video, or any other question.",
  tokens_start: '100',
  tokens_redeem_bonus: '100',
  redeem_window_hours: '48',
};

async function loadSettings() {
  const settings = { ...DEFAULT_SETTINGS };
  try {
    const result = await query('SELECT key, value FROM agent_settings', []);
    for (const row of result.rows) {
      if (row.key in settings) settings[row.key] = row.value;
    }
  } catch (err) {
    console.error('loadSettings failed (using defaults):', err.message);
  }
  return settings;
}

async function loadKnowledge() {
  try {
    const result = await query(
      "SELECT id, question, answer FROM agent_knowledge WHERE active = TRUE ORDER BY id",
      []
    );
    return result.rows;
  } catch (err) {
    console.error('loadKnowledge failed:', err.message);
    return [];
  }
}

async function logChat(role, text, clientId) {
  try {
    await query('INSERT INTO agent_chats (role, text, client_id) VALUES ($1, $2, $3)', [role, String(text).slice(0, 2000), clientId || null]);
  } catch (err) {
    // Logging must never break the reply.
    console.error('logChat failed:', err.message);
  }
}

// Per-person memory (Muse jaisa nizam): the agent remembers what a person
// told it — starting with their name. `who` is a web client id or a
// WhatsApp phone number. Never stores passwords or codes.
async function getMemory(who, key) {
  try {
    const result = await query('SELECT value FROM agent_memory WHERE who = $1 AND key = $2', [who, key]);
    return result.rows.length ? result.rows[0].value : null;
  } catch (err) {
    return null;
  }
}

async function saveMemory(who, key, value) {
  try {
    await query(
      'INSERT INTO agent_memory (who, key, value) VALUES ($1, $2, $3) ON CONFLICT (who, key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()',
      [who, key, String(value).slice(0, 200)]
    );
  } catch (err) {
    console.error('saveMemory failed:', err.message);
  }
}

function requireAdmin(req, res, next) {
  if (!req.session || !req.session.adminId) {
    return res.status(401).json({ error: 'Please log in first.' });
  }
  next();
}

// ---------------------------------------------------------------------------
// Public pages
// ---------------------------------------------------------------------------

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// ---------------------------------------------------------------------------
// Public agent API
// ---------------------------------------------------------------------------

app.get('/api/agent/status', async (req, res) => {
  setPublicCache(res);
  try {
    const count = await query('SELECT COUNT(*)::int AS n FROM admin_users', []);
    res.json({ ok: true, has_admin: count.rows[0].n > 0 });
  } catch (err) {
    res.json({ ok: true, has_admin: false });
  }
});

app.get('/api/agent/settings', async (req, res) => {
  setPublicCache(res);
  const settings = await loadSettings();
  // Only display-safe fields go out. The admin email is never included.
  res.json({
    agent_name: settings.agent_name,
    welcome_message: settings.welcome_message,
  });
});

// Public Supabase config for visitor sign-up (email OTP). The anon key is
// public by design — it is safe to ship to the browser, and Supabase Auth
// enforces its own rules server-side. Without these env vars the sign-up
// screen shows a "setup in progress" note instead of breaking.
app.get('/api/config', (req, res) => {
  setPublicCache(res);
  const url = (process.env.SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  res.json({
    auth_enabled: Boolean(url && anonKey),
    supabase_url: url || null,
    supabase_anon_key: anonKey || null,
    gemini_enabled: Boolean(geminiKey),
    gemini_key: geminiKey || null,
  });
});

// My Agent Browser: open a public page and return readable text.
app.get('/api/agent/browse', async (req, res) => {
  const url = String(req.query.url || '').trim();
  if (!/^https?:\/\//i.test(url)) return res.status(400).json({ error: 'Give a full link starting with http.' });
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7000);
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'MyAgentBrowser/1.0' }, redirect: 'follow' });
    clearTimeout(t);
    if (!r.ok) return res.status(502).json({ error: 'That page did not open (' + r.status + ').' });
    const html = await r.text();
    const title = ((html.match(/<title[^>]*>([\s\S]{0,200}?)<\/title>/i) || [])[1] || '').replace(/\s+/g, ' ').trim();
    let text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<(noscript|template)[\s\S]*?<\/(noscript|template)>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ').trim();
    if (text.length > 6000) text = text.slice(0, 6000);
    res.json({ title, text, url });
  } catch (e) { res.status(502).json({ error: 'That page did not open. Check the link and try again.' }); }
});

// My Agent Browser: search a topic (Wikipedia, free, no key).
app.get('/api/agent/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Write something to search.' });
  const isUrdu = /[\u0600-\u06FF]/.test(q);
  const host = isUrdu ? 'ur.wikipedia.org' : 'en.wikipedia.org';
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7000);
    const r = await fetch('https://' + host + '/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(q) + '&format=json&srlimit=5', { signal: ctrl.signal, headers: { 'User-Agent': 'MyAgentBrowser/1.0' } });
    clearTimeout(t);
    if (!r.ok) return res.status(502).json({ error: 'Search did not answer. Try again.' });
    const d = await r.json();
    const results = ((d.query && d.query.search) || []).map(s => ({
      title: s.title,
      snippet: (s.snippet || '').replace(/<[^>]+>/g, ''),
      url: 'https://' + host + '/wiki/' + encodeURIComponent(s.title.replace(/ /g, '_')),
    }));
    res.json({ results });
  } catch (e) { res.status(502).json({ error: 'Search did not answer. Try again.' }); }
});

app.post('/api/agent/chat', async (req, res) => {
  const message = String((req.body && req.body.message) || '').trim();
  if (!message) return res.status(400).json({ error: 'Please write a message first.' });
  if (message.length > 1000) return res.status(400).json({ error: 'Message is too long.' });

  const settings = await loadSettings();
  const knowledge = await loadKnowledge();
  const clientId = String((req.body && req.body.client_id) || '').trim().slice(0, 80) || null;
  const userName = clientId ? await getMemory(clientId, 'name') : null;
  const answer = answerFor(message, { settings, knowledge, user_name: userName });
  if (answer.remember && clientId) {
    await saveMemory(clientId, answer.remember.key, answer.remember.value);
  }

  // Log both sides (best effort, never blocks the reply).
  logChat('user', message, clientId);
  logChat('assistant', answer.text, clientId);

  res.json({ reply: answer.text, wa: null, fallback: answer.fallback === true });
});

// ---------------------------------------------------------------------------
// Tokens, invite codes & per-user settings (video jaisa nizam)
//
// Every user starts with 100 tokens. A friend's invite code, redeemed within
// 48 hours of joining, gives BOTH sides +100 tokens. Balances and codes live
// in the existing agent_memory table — no new tables needed.
// ---------------------------------------------------------------------------

const TOKENS_START = 100;
const TOKENS_REDEEM_BONUS = 100;

function inviteCodeFor(clientId) {
  const hash = crypto
    .createHash('sha256')
    .update('myagent-invite:' + clientId)
    .digest('hex')
    .toUpperCase();
  return hash.slice(0, 6);
}

async function getTokens(who, start) {
  const startTokens = Number.isFinite(start) && start >= 0 ? start : TOKENS_START;
  const v = await getMemory(who, 'tokens');
  if (v === null || v === undefined || v === '') {
    await saveMemory(who, 'tokens', String(startTokens));
    return startTokens;
  }
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : startTokens;
}

async function addTokens(who, delta, start) {
  const now = await getTokens(who, start);
  const next = Math.max(0, now + delta);
  await saveMemory(who, 'tokens', String(next));
  return next;
}

async function getInviteCode(who) {
  const existing = await getMemory(who, 'invite_code');
  if (existing) return existing;
  const code = inviteCodeFor(who);
  await saveMemory(who, 'invite_code', code);
  return code;
}

function validClientId(id) {
  return typeof id === 'string' && id.trim().length > 0 && id.trim().length <= 80;
}

app.get('/api/agent/account', async (req, res) => {
  const clientId = String(req.query.client_id || '').trim();
  if (!validClientId(clientId)) return res.status(400).json({ error: 'client_id chahiye.' });
  try {
    const settings = await loadSettings();
    const start = parseInt(settings.tokens_start, 10);
    const tokens = await getTokens(clientId, Number.isFinite(start) ? start : undefined);
    const invite_code = await getInviteCode(clientId);
    res.json({ tokens, invite_code });
  } catch (err) {
    res.status(500).json({ error: 'Account load nahi hua.' });
  }
});

app.post('/api/agent/redeem', async (req, res) => {
  const clientId = String((req.body && req.body.client_id) || '').trim();
  const code = String((req.body && req.body.code) || '').trim().toUpperCase();
  if (!validClientId(clientId)) return res.status(400).json({ error: 'client_id chahiye.' });
  if (!/^[A-Z0-9]{6}$/.test(code)) return res.status(400).json({ error: 'Code 6 harf ka hota hai.' });
  try {
    const ownerRow = await query(
      "SELECT who FROM agent_memory WHERE key = 'invite_code' AND value = $1 LIMIT 1",
      [code]
    );
    if (ownerRow.rows.length === 0) {
      return res.status(404).json({ error: 'Ye code ghalat hai. Code dobara check karo.' });
    }
    const owner = ownerRow.rows[0].who;
    if (owner === clientId) {
      return res.status(400).json({ error: 'Apna code khud redeem nahi kar sakte.' });
    }
    const already = await getMemory(clientId, 'redeemed_' + code);
    if (already) {
      return res.status(400).json({ error: 'Ye code pehle hi redeem ho chuka hai.' });
    }
    // The video's rule: redeem within 48 hours of joining (admin can change
    // the window from /admin Settings).
    const settings = await loadSettings();
    const bonus = parseInt(settings.tokens_redeem_bonus, 10);
    const redeemBonus = Number.isFinite(bonus) && bonus >= 0 ? bonus : TOKENS_REDEEM_BONUS;
    const windowH = parseInt(settings.redeem_window_hours, 10);
    const redeemWindowMs = (Number.isFinite(windowH) && windowH > 0 ? windowH : 48) * 60 * 60 * 1000;
    const joined = await query(
      "SELECT updated_at FROM agent_memory WHERE who = $1 AND key = 'invite_code'",
      [clientId]
    );
    if (
      joined.rows.length &&
      Date.now() - new Date(joined.rows[0].updated_at).getTime() > redeemWindowMs
    ) {
      return res.status(400).json({ error: 'The time has passed — the code must be redeemed within the window after creating the account.' });
    }
    await saveMemory(clientId, 'redeemed_' + code, '1');
    const start = parseInt(settings.tokens_start, 10);
    const mine = await addTokens(clientId, redeemBonus, Number.isFinite(start) ? start : undefined);
    await addTokens(owner, redeemBonus, Number.isFinite(start) ? start : undefined);
    res.json({ ok: true, bonus: redeemBonus, tokens: mine });
  } catch (err) {
    console.error('redeem failed:', err.message);
    res.status(500).json({ error: 'Redeem nahi hua. Dobara try karo.' });
  }
});

// Small per-user settings (onboarding flag, feed prompt, appearance). Only
// whitelisted keys, short values — never passwords or codes.
const MEMORY_KEYS = ['onboarded', 'feed_prompt', 'appearance'];
app.post('/api/agent/memory', async (req, res) => {
  const clientId = String((req.body && req.body.client_id) || '').trim();
  const key = String((req.body && req.body.key) || '').trim();
  const value = String((req.body && req.body.value) || '').slice(0, 500);
  if (!validClientId(clientId)) return res.status(400).json({ error: 'client_id chahiye.' });
  if (!MEMORY_KEYS.includes(key)) return res.status(400).json({ error: 'Ye setting save nahi hoti.' });
  try {
    await saveMemory(clientId, key, value);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Save nahi hua.' });
  }
});

app.get('/api/agent/memory', async (req, res) => {
  const clientId = String(req.query.client_id || '').trim();
  const key = String(req.query.key || '').trim();
  if (!validClientId(clientId)) return res.status(400).json({ error: 'client_id chahiye.' });
  if (!MEMORY_KEYS.includes(key)) return res.status(400).json({ error: 'Ye setting nahi hai.' });
  const value = await getMemory(clientId, key);
  res.json({ value: value === null ? null : value });
});

// ---------------------------------------------------------------------------
// WhatsApp webhook (Meta WhatsApp Cloud API)
//
// People can talk to the agent on WhatsApp: Meta forwards each incoming
// message to POST /webhook/whatsapp, the brain answers, and the reply goes
// back through the Graph API. Env vars (set on Vercel after the Meta
// WhatsApp setup): WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID and
// WEBHOOK_VERIFY_TOKEN. Without them the webhook verifies but cannot reply.
// NOTE: a phone number registered to the Cloud API cannot also be used in
// the WhatsApp Business app on the phone — use a test number first, or a
// second number, before moving the store number over.
// ---------------------------------------------------------------------------

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || '';
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
const WEBHOOK_VERIFY_TOKEN = process.env.WEBHOOK_VERIFY_TOKEN || '';

async function sendWhatsAppMessage(to, text) {
  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    console.error('WhatsApp is not configured (WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID missing).');
    return false;
  }
  try {
    const res = await fetch(
      'https://graph.facebook.com/v21.0/' + WHATSAPP_PHONE_NUMBER_ID + '/messages',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + WHATSAPP_TOKEN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'text',
          text: { preview_url: false, body: String(text).slice(0, 4000) },
        }),
      }
    );
    if (!res.ok) console.error('WhatsApp send failed:', res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error('WhatsApp send error:', err.message);
    return false;
  }
}

// Meta verifies the webhook with a GET request.
app.get('/webhook/whatsapp', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token && token === WEBHOOK_VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// Meta delivers incoming WhatsApp messages here.
app.post('/webhook/whatsapp', async (req, res) => {
  // Answer Meta immediately; the reply is sent after.
  res.sendStatus(200);
  try {
    const body = req.body || {};
    const entries = Array.isArray(body.entry) ? body.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = (change && change.value) || {};
        const messages = Array.isArray(value.messages) ? value.messages : [];
        for (const msg of messages) {
          if (msg.type !== 'text' || !msg.text || !msg.text.body) continue;
          const from = msg.from;
          const text = String(msg.text.body).trim();
          if (!from || !text) continue;
          const settings = await loadSettings();
          const knowledge = await loadKnowledge();
          const userName = await getMemory('wa:' + from, 'name');
          const answer = answerFor(text, { settings, knowledge, user_name: userName });
          if (answer.remember) {
            await saveMemory('wa:' + from, answer.remember.key, answer.remember.value);
          }
          logChat('user', '[WhatsApp] ' + text, 'wa:' + from);
          logChat('assistant', answer.text, 'wa:' + from);
          await sendWhatsAppMessage(from, answer.text);
        }
      }
    }
  } catch (err) {
    console.error('WhatsApp webhook error:', err.message);
  }
});

// ---------------------------------------------------------------------------
// Admin auth (password only; the admin sets the password themself on /admin)
// ---------------------------------------------------------------------------

app.get('/api/admin/status', async (req, res) => {
  try {
    const count = await query('SELECT COUNT(*)::int AS n FROM admin_users', []);
    // The admin email address is NEVER sent to the browser, so it can never
    // appear on any page or in any response.
    res.json({
      has_admin: count.rows[0].n > 0,
      logged_in: Boolean(req.session && req.session.adminId),
    });
  } catch (err) {
    res.status(503).json({ error: 'Database is not ready yet. Please try again in a minute.' });
  }
});

// Create the FIRST admin account. Only works when no admin exists yet, and
// only for the ADMIN_EMAIL set in the server environment.
app.post('/api/admin/setup', loginRateLimit, async (req, res) => {
  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    const password = String((req.body && req.body.password) || '');
    if (!ADMIN_EMAIL) {
      return res.status(500).json({ error: 'Admin email is not configured on the server.' });
    }
    if (email !== ADMIN_EMAIL) {
      return res.status(403).json({ error: 'This email is not the admin email for this app.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const count = await query('SELECT COUNT(*)::int AS n FROM admin_users', []);
    if (count.rows[0].n > 0) {
      return res.status(403).json({ error: 'An admin account already exists. Please log in.' });
    }
    const hash = await bcrypt.hash(password, 10);
    let created;
    try {
      created = await query(
        'INSERT INTO admin_users (username, password_hash) VALUES ($1, $2) RETURNING id',
        [email, hash]
      );
    } catch (err) {
      if (err.code === '23505') {
        return res.status(400).json({ error: 'That email already has an admin account.' });
      }
      throw err;
    }
    req.session.adminId = created.rows[0].id;
    res.json({ ok: true });
  } catch (err) {
    console.error('admin setup failed:', err.message);
    res.status(500).json({ error: 'Could not create the admin account. Please try again.' });
  }
});

app.post('/api/admin/login', loginRateLimit, async (req, res) => {
  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    const password = String((req.body && req.body.password) || '');
    const result = await query(
      'SELECT id, password_hash FROM admin_users WHERE username = $1',
      [email]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Wrong email or password.' });
    }
    const admin = result.rows[0];
    const passwordOk = await bcrypt.compare(password, admin.password_hash);
    if (!passwordOk) {
      return res.status(401).json({ error: 'Wrong email or password.' });
    }
    req.session.adminId = admin.id;
    res.json({ ok: true });
  } catch (err) {
    console.error('admin login failed:', err.message);
    res.status(500).json({ error: 'Could not log in. Please try again.' });
  }
});

app.post('/api/admin/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

// ---------------------------------------------------------------------------
// Admin API (login required)
// ---------------------------------------------------------------------------

app.get('/api/admin/settings', requireAdmin, async (req, res) => {
  const settings = await loadSettings();
  res.json({ settings });
});

app.put('/api/admin/settings', requireAdmin, async (req, res) => {
  const body = req.body || {};
  const allowed = ['agent_name', 'welcome_message', 'tokens_start', 'tokens_redeem_bonus', 'redeem_window_hours'];
  try {
    for (const key of allowed) {
      if (typeof body[key] === 'string' && body[key].trim() !== '') {
        await query(
          'INSERT INTO agent_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
          [key, body[key].trim()]
        );
      }
    }
    const settings = await loadSettings();
    res.json({ ok: true, settings });
  } catch (err) {
    console.error('save settings failed:', err.message);
    res.status(500).json({ error: 'Could not save settings.' });
  }
});

app.get('/api/admin/knowledge', requireAdmin, async (req, res) => {
  try {
    const result = await query(
      'SELECT id, question, answer, active, created_at FROM agent_knowledge ORDER BY id',
      []
    );
    res.json({ knowledge: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Could not load knowledge.' });
  }
});

app.post('/api/admin/knowledge', requireAdmin, async (req, res) => {
  const question = String((req.body && req.body.question) || '').trim();
  const answer = String((req.body && req.body.answer) || '').trim();
  if (!question || !answer) {
    return res.status(400).json({ error: 'Question and answer are both required.' });
  }
  try {
    const created = await query(
      'INSERT INTO agent_knowledge (question, answer, active) VALUES ($1, $2, TRUE) RETURNING id, question, answer, active, created_at',
      [question, answer]
    );
    res.json({ ok: true, item: created.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Could not add this.' });
  }
});

app.put('/api/admin/knowledge/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const question = String((req.body && req.body.question) || '').trim();
  const answer = String((req.body && req.body.answer) || '').trim();
  const active = req.body && req.body.active !== false;
  if (!id || !question || !answer) {
    return res.status(400).json({ error: 'Question and answer are both required.' });
  }
  try {
    const updated = await query(
      'UPDATE agent_knowledge SET question = $1, answer = $2, active = $3 WHERE id = $4 RETURNING id, question, answer, active, created_at',
      [question, answer, active, id]
    );
    if (updated.rows.length === 0) return res.status(404).json({ error: 'Not found.' });
    res.json({ ok: true, item: updated.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Could not save this.' });
  }
});

app.delete('/api/admin/knowledge/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  try {
    await query('DELETE FROM agent_knowledge WHERE id = $1', [id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete this.' });
  }
});

app.get('/api/admin/chats', requireAdmin, async (req, res) => {
  try {
    const who = String(req.query.who || '').trim().slice(0, 80);
    if (who) {
      const result = await query(
        'SELECT id, role, text, client_id, created_at FROM agent_chats WHERE client_id = $1 ORDER BY id ASC LIMIT 200',
        [who]
      );
      return res.json({ chats: result.rows });
    }
    const result = await query(
      'SELECT id, role, text, client_id, created_at FROM agent_chats ORDER BY id DESC LIMIT 50',
      []
    );
    res.json({ chats: result.rows.reverse() });
  } catch (err) {
    res.status(500).json({ error: 'Could not load chats.' });
  }
});

// All users: everyone who ever chatted or has saved memory (name, tokens,
// invite code), with message counts and last activity — so the admin can
// see every person using the app.
app.get('/api/admin/users', requireAdmin, async (req, res) => {
  try {
    const mem = await query(
      `SELECT who,
        MAX(CASE WHEN key = 'name' THEN value END) AS name,
        MAX(CASE WHEN key = 'tokens' THEN value END) AS tokens,
        MAX(CASE WHEN key = 'invite_code' THEN value END) AS invite_code,
        MAX(updated_at) AS last_seen
       FROM agent_memory GROUP BY who ORDER BY last_seen DESC LIMIT 200`,
      []
    );
    const chats = await query(
      `SELECT client_id, COUNT(*)::int AS msgs, MAX(created_at) AS last_chat
       FROM agent_chats WHERE client_id IS NOT NULL GROUP BY client_id`,
      []
    );
    const byWho = {};
    for (const row of mem.rows) {
      byWho[row.who] = {
        who: row.who,
        name: row.name || '',
        tokens: row.tokens === null ? null : parseInt(row.tokens, 10),
        invite_code: row.invite_code || '',
        msgs: 0,
        last_seen: row.last_seen,
      };
    }
    for (const row of chats.rows) {
      if (!byWho[row.client_id]) {
        byWho[row.client_id] = { who: row.client_id, name: '', tokens: null, invite_code: '', msgs: 0, last_seen: null };
      }
      byWho[row.client_id].msgs = row.msgs;
      if (!byWho[row.client_id].last_seen || new Date(row.last_chat) > new Date(byWho[row.client_id].last_seen)) {
        byWho[row.client_id].last_seen = row.last_chat;
      }
    }
    const users = Object.values(byWho).sort(
      (a, b) => new Date(b.last_seen || 0) - new Date(a.last_seen || 0)
    );
    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: 'Could not load users.' });
  }
});

// Set one user's token balance (admin control over the token system).
app.post('/api/admin/users/:who/tokens', requireAdmin, async (req, res) => {
  const who = String(req.params.who || '').trim().slice(0, 80);
  const tokens = parseInt(req.body && req.body.tokens, 10);
  if (!who || !Number.isFinite(tokens) || tokens < 0 || tokens > 1000000) {
    return res.status(400).json({ error: 'Sahi token number likho (0 se 1000000 tak).' });
  }
  try {
    await saveMemory(who, 'tokens', String(tokens));
    res.json({ ok: true, tokens });
  } catch (err) {
    res.status(500).json({ error: 'Could not set tokens.' });
  }
});

// Delete one user's data (their saved memory and their chats).
app.delete('/api/admin/users/:who', requireAdmin, async (req, res) => {
  const who = String(req.params.who || '').trim().slice(0, 80);
  if (!who) return res.status(400).json({ error: 'User chahiye.' });
  try {
    await query('DELETE FROM agent_memory WHERE who = $1', [who]);
    await query('DELETE FROM agent_chats WHERE client_id = $1', [who]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete this user.' });
  }
});

app.get('/api/admin/stats', requireAdmin, async (req, res) => {
  try {
    const k = await query("SELECT COUNT(*)::int AS n FROM agent_knowledge WHERE active = TRUE", []);
    const c = await query('SELECT COUNT(*)::int AS n FROM agent_chats', []);
    const t = await query("SELECT COUNT(*)::int AS n FROM agent_chats WHERE created_at >= NOW() - INTERVAL '1 day'", []);
    const u = await query('SELECT COUNT(DISTINCT who)::int AS n FROM agent_memory', []);
    res.json({
      knowledge_active: k.rows[0].n,
      chats_total: c.rows[0].n,
      chats_today: t.rows[0].n,
      users_total: u.rows[0].n,
    });
  } catch (err) {
    res.status(500).json({ error: 'Could not load stats.' });
  }
});

module.exports = app;
