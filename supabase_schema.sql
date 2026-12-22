-- ============================================================================
-- Mind Overthinking LMS — Supabase Schema & Seed Data
-- Jalankan seluruh skrip ini di Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

create table if not exists app_users (
  username text primary key,
  password_hash text not null,
  role text not null default 'user',
  display_name text not null,
  student_class text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists app_settings (
  id int primary key default 1,
  cbt_open boolean not null default true,
  cbt_duration_minutes int not null default 20,
  chat_forum_locked boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists app_meetings (
  id text primary key,
  "order" int not null default 1,
  title text not null,
  summary text not null default '',
  objectives text not null default '',
  content text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists app_questions (
  id text primary key,
  category text not null default 'latihan',
  type text not null default 'mc',
  prompt text not null,
  options jsonb not null default '[]'::jsonb,
  correct_index int not null default 0,
  explanation text not null default '',
  points int not null default 20,
  created_at timestamptz not null default now()
);

create table if not exists app_attempts (
  id text primary key,
  username text not null,
  display_name text not null default '',
  student_class text not null default '',
  category text not null default 'latihan',
  answers jsonb not null default '{}'::jsonb,
  mc_correct int not null default 0,
  mc_total int not null default 0,
  mc_points_earned int not null default 0,
  mc_points_max int not null default 0,
  essay_count int not null default 0,
  essay_points_max int not null default 0,
  total_points_max int not null default 0,
  essay_scores jsonb not null default '{}'::jsonb,
  essay_feedback jsonb not null default '{}'::jsonb,
  score int not null default 0,
  status text not null default 'graded',
  duration_seconds int not null default 0,
  submitted_at timestamptz not null default now(),
  graded_at timestamptz
);

create table if not exists app_progress (
  username text primary key,
  completed_meetings jsonb not null default '[]'::jsonb,
  passed_checkpoints jsonb not null default '{}'::jsonb,
  completed_levels jsonb not null default '[]'::jsonb,
  xp int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists app_chat (
  id text primary key,
  channel text not null default 'forum',
  peer_username text not null default '',
  sender_username text not null,
  sender_name text not null,
  sender_role text not null default 'user',
  text text not null,
  is_announcement boolean not null default false,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists app_videos (
  id text primary key,
  title text not null,
  filename text not null,
  size_mb numeric not null default 0,
  mime_type text not null default 'video/mp4',
  questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

-- ============================================================================
-- SEED DATA AWAL (Akun Demo sama dengan lokal: guru.bk/Guru1234 & siswa.bk/Siswa1234)
-- ============================================================================

insert into app_users (username, password_hash, role, display_name, student_class) values
  ('guru.bk', 'pbkdf2$100000$bzX8Sf9cYiOLC6/rDhVodw==$GWxTz22lU8+LY14wb78jRhq2gM1IlKS+3/TrNRXgxZk=', 'admin', 'Ibu / Bapak Guru BK', ''),
  ('siswa.bk', 'pbkdf2$100000$FfzfBCAxoDIaebf4OH4OoA==$BgqDVvZ7Z036MZOL0lqZLxTBxU113IH4IFxmBFOwx9w=', 'user', 'Nabila Putri', 'X-1')
on conflict (username) do nothing;

insert into app_settings (id, cbt_open, cbt_duration_minutes, chat_forum_locked) values
  (1, true, 20, false)
on conflict (id) do nothing;

insert into app_meetings (id, "order", title, summary, objectives, content, attachments) values
  ('m_1', 1, 'Pertemuan 1: Mengenal Overthinking pada Remaja',
   'Memahami pengertian, ciri-ciri awal, dan perbedaan antara refleksi sehat dengan overthinking.',
   'Siswa mampu menjelaskan arti overthinking dan mengenali tanda-tandanya dalam keseharian.',
   'Overthinking adalah kebiasaan memikirkan suatu hal secara berlebihan dan berulang hingga menimbulkan kecemasan serta menghambat tindakan. Pada remaja, kondisi ini sering muncul menjelang ujian, saat interaksi sosial, atau ketika membandingkan diri di media sosial.',
   '[{"type":"ebook","label":"E-Book: Mengenal & Memahami Overthinking Remaja","refId":"ebook","url":""},{"type":"infografis","label":"Infografis: Penyebab & Dampak Overthinking","refId":"infografis","url":""}]'::jsonb),
  ('m_2', 2, 'Pertemuan 2: Strategi Mengelola Pikiran Berlebih',
   'Belajar membedakan fakta vs asumsi serta mempraktikkan teknik napas sadar.',
   'Siswa mampu mempraktikkan langkah sederhana meredakan overthinking saat pemicu muncul.',
   'Setelah mengenali pemicu, langkah berikutnya adalah melatih regulasi emosi melalui teknik pernapasan teratur, grounding, serta menulis pikiran (thought dump) untuk memisahkan mana yang ada di bawah kendali kita dan mana yang tidak.',
   '[{"type":"video","label":"Video Pembelajaran Overthinking","refId":"video","url":""},{"type":"game","label":"Game Interaktif: 6 Pulau Pikiran","refId":"map","url":""}]'::jsonb),
  ('m_3', 3, 'Pertemuan 3: Evaluasi & Konsultasi Reflektif',
   'Mengukur pemahaman melalui Latihan soal, Ujian CBT, serta berdiskusi di Forum Kelas atau Chat Privat Guru BK.',
   'Siswa mampu menyimpulkan rencana aksi pribadi untuk menghadapi situasi pemicu overthinking.',
   'Pada pertemuan terakhir ini, silakan kerjakan tab Latihan untuk pemanasan, lalu lanjutkan ke Ujian CBT (1 kali pengerjaan). Jika masih ada pertanyaan atau ingin curhat secara privat, gunakan menu Chat.',
   '[{"type":"cbt","label":"Menu CBT: Latihan & Ujian Akhir","refId":"cbt","url":""},{"type":"chat","label":"Chat & Konsultasi Privat Guru BK","refId":"chat","url":""}]'::jsonb)
on conflict (id) do nothing;

insert into app_questions (id, category, type, prompt, options, correct_index, explanation, points) values
  ('q_lat_1', 'latihan', 'mc', 'Manakah yang termasuk contoh overthinking?',
   '["Menyusun jadwal belajar untuk besok","Terus memikirkan apakah teman marah hanya karena pesan belum dibalas","Mencatat materi penting saat pelajaran","Beristirahat cukup sebelum ujian"]'::jsonb,
   1, 'Menyimpulkan teman marah tanpa bukti jelas lalu memikirkannya berulang adalah ciri overthinking.', 20),
  ('q_lat_2', 'latihan', 'mc', 'Apa tujuan utama teknik ''membedakan fakta dan asumsi''?',
   '["Agar kita selalu menang berdebat","Mengurangi pikiran buruk yang belum tentu benar terjadi","Membuat semua masalah hilang seketika","Menghindari semua orang"]'::jsonb,
   1, 'Membedakan fakta dan asumsi membantu pikiran tetap realistis dan tenang.', 20),
  ('q_lat_3', 'latihan', 'essay', 'Tuliskan 1 situasi di sekolah yang paling sering membuatmu overthinking, lalu bagaimana cara sederhana menghadapinya?',
   '[]'::jsonb, 0, 'Jawaban bersifat reflektif pribadi.', 20),
  ('q_cbt_1', 'cbt', 'mc', 'Perbedaan utama antara refleksi diri yang sehat dan overthinking adalah...',
   '["Refleksi fokus mencari pelajaran dan solusi, sedangkan overthinking berputar di kecemasan","Refleksi hanya dilakukan saat malam hari","Overthinking selalu membuat orang lebih produktif","Tidak ada perbedaan sama sekali"]'::jsonb,
   0, 'Refleksi bersifat konstruktif dan berakhir pada tindakan; overthinking berulang tanpa solusi.', 20),
  ('q_cbt_2', 'cbt', 'mc', 'Saat jantung berdebar karena memikirkan kemungkinan terburuk sebelum presentasi, langkah yang paling tepat adalah...',
   '["Membatalkan presentasi mendadak","Melakukan teknik napas dalam perlahan dan fokus pada poin utama materi","Membandingkan diri dengan teman yang lebih lancar","Membayangkan kegagalan berulang kali"]'::jsonb,
   1, 'Napas dalam membantu menenangkan sistem saraf dan mengalihkan fokus ke hal yang bisa dikendalikan.', 20),
  ('q_cbt_3', 'cbt', 'mc', 'Dampak overthinking yang berkepanjangan terhadap kehidupan remaja di sekolah antara lain...',
   '["Meningkatkan kualitas tidur","Sulit berkonsentrasi dan mudah kelelahan mental","Selalu percaya diri di depan umum","Menambah kecepatan menghafal"]'::jsonb,
   1, 'Overthinking menguras energi mental sehingga mengganggu fokus dan istirahat.', 20),
  ('q_cbt_4', 'cbt', 'mc', 'Pernyataan berikut yang merupakan contoh ''mengganti pikiran negatif menjadi lebih seimbang'' adalah...',
   '["Aku pasti gagal di semua mata pelajaran","Kalau nilaiku turun sekali, aku tidak berguna","Nilai ini memang belum maksimal, tetapi aku bisa belajar dari kesalahan untuk pertemuan berikutnya","Tidak ada gunanya mencoba lagi"]'::jsonb,
   2, 'Pikiran seimbang mengakui kenyataan tanpa menghakimi diri secara berlebihan.', 20),
  ('q_cbt_5', 'cbt', 'essay', 'Jelaskan dengan bahasamu sendiri: 2 penyebab overthinking pada remaja dan 2 langkah konkret yang akan kamu terapkan untuk mengatasinya!',
   '[]'::jsonb, 0, 'Dinilai berdasarkan ketepatan konsep dan kejelasan rencana aksi.', 20)
on conflict (id) do nothing;

insert into app_chat (id, channel, peer_username, sender_username, sender_name, sender_role, text, is_announcement, hidden) values
  ('msg_welcome', 'forum', '', 'guru.bk', 'Ibu / Bapak Guru BK', 'admin',
   'Selamat datang di Forum Kelas Mind Overthinking! Silakan berdiskusi secara sopan mengenai materi per pertemuan. Untuk curhat atau konsultasi pribadi, gunakan tab Chat Privat Guru BK.',
   true, false)
on conflict (id) do nothing;

insert into app_videos (id, title, filename, size_mb, mime_type, questions) values
  ('01c9e029ee274a84ba8837435465d8e6', 'Mengenal Overthinking', '01c9e029ee274a84ba8837435465d8e6.mp4', 58.36, 'video/mp4',
   '[
     {"id":"vq_1","timeSec":15,"prompt":"Apa tanda paling umum bahwa seseorang sedang mengalami overthinking?","options":["Berpikir terstruktur lalu mengambil tindakan","Memutar ulang kekhawatiran yang sama tanpa solusi","Beristirahat dengan tenang saat malam","Berdiskusi singkat dengan teman"],"correctIndex":1,"explanation":"Overthinking terjadi ketika pikiran terjebak mengulang kekhawatiran secara berlebihan tanpa menghasilkan langkah nyata."},
     {"id":"vq_2","timeSec":40,"prompt":"Langkah pertama yang disarankan saat pikiran mulai penuh adalah...","options":["Menyalahkan diri sendiri","Memaksa diri tidak berpikir sama sekali","Menarik napas dalam dan menuliskan apa yang dirasakan","Mengabaikan masalah selamanya"],"correctIndex":2,"explanation":"Teknik napas sadar dan menuliskan pikiran membantu menurunkan ketegangan serta membedakan fakta dari asumsi."}
   ]'::jsonb)
on conflict (id) do nothing;
