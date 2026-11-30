-- My Agent - seed data. Run AFTER db/schema.sql in Supabase SQL Editor.
-- Safe to re-run: settings upsert, knowledge inserts are new rows each run,
-- so run this only ONCE unless you want duplicate knowledge rows.

INSERT INTO agent_settings (key, value) VALUES
  ('agent_name', 'My Agent'),
  ('welcome_message', 'Assalam o Alaikum! Main My Agent hoon. Mujh se kuch bhi poochho — Muse AI, video, ya koi aur sawal.')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

INSERT INTO agent_knowledge (question, answer, active) VALUES
('Muse AI kya hai', 'Muse AI Meta ka personal AI assistant hai. Ye chat karta hai, tumhe yaad rakhta hai, tumhare apps se connect hota hai, background mein kaam karta hai, images aur videos banata hai, aur voice se bhi baat karta hai. Website: muse.ai. Free plan bhi hai.', TRUE),
('Muse AI account kaise banaye', 'Muse AI account banane ke liye: 1. muse.ai kholo 2. Email ya phone number daalo, Continue dabao 3. Code aayega, woh daalo 4. Naam aur date of birth likho 5. Age check (18+) poora karo 6. Apne assistant ka naam rakho, phir chat shuru! Pakistan mein Muse officially waitlist par hai, aur naye account par 18+ age check aata hai.', TRUE),
('Token kya hai', 'Token Muse ki currency hai — har jawab, photo aur video par token kharch hote hain. Video par sab se zyada lagte hain. Free plan mein limited token milte hain. Redeem code se bonus token mil sakte hain — code Settings → General → Redeem mein daalna hota hai, account banane ke 48 ghante ke andar. Offer badal sakta hai, is liye apne account mein balance khud check karo.', TRUE),
('Video kaise banaye', 'Video banane ke liye prompt likho — jaise "aik aadmi chai bana raha hai" — AI chhoti video clips banata hai (aik clip 8 second ki, aik scene). Apni photo se bhi video banti hai. Music/audio alag se lagta hai. Video par token zyada lagte hain.', TRUE),
('Voice kya hai', 'Voice ke do tareeqe hain: mic dabao aur bol kar baat karo, ya AI ki awaz mein jawab suno. Video mein asli awaz tumhari apni recording hoti hai — phone par record karo, phir video par lagao.', TRUE);
