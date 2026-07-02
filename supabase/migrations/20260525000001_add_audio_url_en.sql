-- 1.0.5 音声品質改善: 英語 WaveNet/Neural2 音声の URL カラム + Storage バケット
--
-- 背景:
--   これまで audio_url 系カラムは存在せず、全音声が端末 TTS (expo-speech) 読み上げだった。
--   英語の iOS 標準 TTS はロボ声で、Audio Tours を名乗る商品品質に達していない。
--   Google Cloud TTS (en-US Neural2) で事前生成した MP3 を Supabase Storage に置き、
--   アプリは audio_url_en があれば MP3 再生、なければ端末 TTS にフォールバックする。
--
-- 生成スクリプト: scripts/generate-tts-english.js

-- spots に英語音声 URL カラムを追加
ALTER TABLE public.spots
  ADD COLUMN IF NOT EXISTS audio_url_en text;

COMMENT ON COLUMN public.spots.audio_url_en IS
  '英語音声ガイド MP3 の URL (Google Cloud TTS Neural2 事前生成、Supabase Storage)。NULL なら端末 TTS フォールバック';

-- 公開読み取りの audio バケット（存在しなければ作成）
INSERT INTO storage.buckets (id, name, public)
VALUES ('audio-en', 'audio-en', true)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: 誰でも読める、書き込みは service_role のみ（デフォルトで書き込みポリシー無し = 拒否）
DROP POLICY IF EXISTS "audio_en_public_read" ON storage.objects;
CREATE POLICY "audio_en_public_read"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'audio-en');
