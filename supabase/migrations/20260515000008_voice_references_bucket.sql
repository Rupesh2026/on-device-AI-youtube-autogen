-- Create private Supabase Storage bucket for voice reference audio
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'voice-references',
  'voice-references',
  false,
  52428800,  -- 50 MB max per file
  ARRAY['audio/wav', 'audio/webm', 'audio/ogg', 'audio/mp4']
)
ON CONFLICT (id) DO NOTHING;

-- Users can upload/read/delete only their own files (path starts with their user_id)
CREATE POLICY "Users manage own voice files"
  ON storage.objects FOR ALL
  USING (
    bucket_id = 'voice-references'
    AND auth.uid()::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'voice-references'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );
