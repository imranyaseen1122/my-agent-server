-- My Agent - seed data. Run AFTER db/schema.sql in Supabase SQL Editor.
-- Safe to re-run: settings upsert, knowledge inserts are new rows each run,
-- so run this only ONCE unless you want duplicate knowledge rows.

INSERT INTO agent_settings (key, value) VALUES
  ('agent_name', 'My Agent'),
  ('welcome_message', 'Assalam o Alaikum! Main My Agent hoon. Mujh se kuch bhi poochho — store, Muse AI, video, ya koi aur sawal.'),
  ('whatsapp_number', '+923372856143'),
  ('store_deals_url', 'https://ronaq-deals.vercel.app'),
  ('store_digital_url', 'https://ronaq-digital.vercel.app')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

INSERT INTO agent_knowledge (question, answer, active) VALUES
('Muse AI kya hai', 'Muse AI Meta ka personal AI assistant hai. Ye chat karta hai, tumhe yaad rakhta hai, tumhare apps se connect hota hai, background mein kaam karta hai, images aur videos banata hai, aur voice se bhi baat karta hai. Website: muse.ai. Free plan bhi hai.', TRUE),
('Muse AI account kaise banaye', 'Muse AI account banane ke liye: 1. muse.ai kholo 2. Email ya phone number daalo, Continue dabao 3. Code aayega, woh daalo 4. Naam aur date of birth likho 5. Age check (18+) poora karo 6. Apne assistant ka naam rakho, phir chat shuru! Pakistan mein Muse officially waitlist par hai, aur naye account par 18+ age check aata hai.', TRUE),
('Token kya hai', 'Token Muse ki currency hai — har jawab, photo aur video par token kharch hote hain. Video par sab se zyada lagte hain. Free plan mein limited token milte hain. Redeem code se bonus token mil sakte hain — code Settings → General → Redeem mein daalna hota hai, account banane ke 48 ghante ke andar. Offer badal sakta hai, is liye apne account mein balance khud check karo.', TRUE),
('Video kaise banaye', 'Video banane ke liye prompt likho — jaise "aik aadmi chai bana raha hai" — AI chhoti video clips banata hai (aik clip 8 second ki, aik scene). Apni photo se bhi video banti hai. Music/audio alag se lagta hai. Video par token zyada lagte hain.', TRUE),
('Voice kya hai', 'Voice ke do tareeqe hain: mic dabao aur bol kar baat karo, ya AI ki awaz mein jawab suno. Video mein asli awaz tumhari apni recording hoti hai — phone par record karo, phir video par lagao.', TRUE),
('Ronaq Deals kya hai', 'Ronaq Deals Imran ka online store hai — 76 products, Electronics, Fashion, Home & Kitchen, Beauty, Mobile Accessories aur bohat kuch. COD available hai, Rs 5,000+ par delivery FREE hai. Store: https://ronaq-deals.vercel.app', TRUE),
('Delivery charges kitne hain', 'Rs 5,000 ya zyada ka order ho to delivery FREE hai. Is se kam par delivery charges Rs 200 hain. Delivery poore Pakistan mein hoti hai.', TRUE),
('Payment kaise karein', 'Payment: Cash on Delivery (COD) available hai. JazzCash / Easypaisa se bhi pay kar sakte hain — number WhatsApp par milega.', TRUE),
('Ronaq Digital services kya hain', 'Ronaq Digital par 15 services hain: Video Editing, Logo Design, Post & Banner Design, TikTok / Facebook / Complete Account Setup, Social Media Management, Premium Account, Digital Marketing Course, TikTok Accounts (UK & all countries), Muse AI Account, Muse AI Tokens, aur Create a New Website. Services ki price WhatsApp par confirm hoti hai. Payment pehle JazzCash / Easypaisa se — COD nahi hai.', TRUE),
('Order kaise karein', 'Order karne ke liye store par product par "Add to Cart" dabao, phir cart se WhatsApp par order bhejo. Ya seedha WhatsApp par product ka naam likh kar order do. Store: https://ronaq-deals.vercel.app', TRUE);
