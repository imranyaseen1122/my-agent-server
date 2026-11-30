-- My Agent - seed data. Run AFTER db/schema.sql in Supabase SQL Editor.
-- Safe to re-run: settings upsert, knowledge inserts are new rows each run,
-- so run this only ONCE unless you want duplicate knowledge rows.

INSERT INTO agent_settings (key, value) VALUES
  ('agent_name', 'My Agent'),
  ('welcome_message', 'Hello! I''m My Agent. Ask me anything — Muse AI, video, or any other question.')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

INSERT INTO agent_knowledge (question, answer, active) VALUES
('What is Muse AI', 'Muse AI is Meta''s personal AI assistant. It chats, remembers you, connects to your apps, works in the background, makes images and videos, and talks by voice too. Website: muse.ai. There is a free plan too.', TRUE),
('How to create a Muse AI account', 'To create a Muse AI account: 1. Open muse.ai 2. Enter your email or phone number, tap Continue 3. Enter the code you receive 4. Write your name and date of birth 5. Complete the age check (18+) 6. Name your assistant, then start chatting! In Pakistan Muse is officially on the waitlist, and new accounts get an 18+ age check.', TRUE),
('What is a token', 'Tokens are My Agent''s currency — every user starts with 100 tokens. Redeem a friend''s invite code and you BOTH get +100 tokens (within 48 hours of creating the account). To see your code and balance, open Settings → Invite & Redeem. Never share your password or code with anyone.', TRUE),
('How to make a video', 'To make a video, write a prompt — like "a man making tea" — and the AI makes short video clips (one clip is 8 seconds, one scene). Videos can also be made from your photo. Music/audio is added separately.', TRUE),
('What is voice', 'There are two ways to use voice: tap the mic and talk, or listen to an answer in the AI''s voice. In a video, the real voice is your own recording — record it on your phone, then add it to the video.', TRUE);
