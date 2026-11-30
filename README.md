# My Agent

A Muse-like personal AI assistant app: chat with a rule-based assistant,
an admin panel that controls the whole app, PWA install (phone + computer),
and a WhatsApp webhook so people can talk to the agent on WhatsApp.

## What it does

- **Chat** (`/`): Muse-style chat UI. The assistant answers from its built-in
  knowledge and the admin-managed knowledge base. Anything it does not know
  hands off to WhatsApp instead of inventing an answer.
- **Memory** (Muse-like): if a visitor says "mera naam Ali hai", the agent
  remembers the name and greets them by it next time — on web and WhatsApp.
- **Admin** (`/admin`): login with the admin email + a password the admin
  sets themself on first setup. Controls: agent name, welcome message,
  WhatsApp number, store links, knowledge Q&A (add / edit / on-off /
  delete), recent chats, stats. The admin email is never shown anywhere.
- **PWA**: `manifest.json` + service worker — install from Chrome on the
  phone ("Add to Home screen") and on the computer (Install in the address
  bar). Works as a website too.
- **WhatsApp** (`/webhook/whatsapp`): Meta WhatsApp Cloud API webhook.
  Incoming WhatsApp messages get answered by the same brain and replied to
  through the Graph API. Needs `WHATSAPP_TOKEN`,
  `WHATSAPP_PHONE_NUMBER_ID`, `WEBHOOK_VERIFY_TOKEN` in env.
  NOTE: a number registered to the Cloud API cannot also be used in the
  WhatsApp Business app on the phone — use a test number first.

## Run locally

```
npm install
npm start   # http://localhost:3000
```

Needs `DATABASE_URL` (Supabase session pooler URI) for admin, knowledge,
chats and memory. Without it the app still boots and the chat answers from
its built-in knowledge only.

## Database

Supabase project `my-agent` (free). Run in SQL Editor, in order:

1. `db/schema.sql` — tables: admin_users, session, agent_settings,
   agent_knowledge, agent_chats, agent_memory.
2. `db/seed_agent.sql` — default settings + starter knowledge (run once).

## Env vars (Vercel)

- `DATABASE_URL` — Supabase session pooler URI (ap-south-1)
- `SESSION_SECRET` — random string
- `ADMIN_EMAIL` — the admin login email (never shown on the app)
- `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WEBHOOK_VERIFY_TOKEN`
  — set after the Meta WhatsApp setup; the app works without them.

## Deploy

Vercel Hobby (free, no card): project `my-agent`, repo
`imranyaseen1122/my-agent-server`, region `bom1` (vercel.json).
