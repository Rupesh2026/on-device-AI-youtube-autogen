import { supabase } from '@reelforge/db';

/**
 * Returns a 1-hour signed Supabase Storage URL for the user's voice reference
 * in the given language, or null if no clone has been recorded.
 */
export async function getUserVoiceCloneUrl(
  userId: string,
  language: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('voice_clones')
    .select('storage_path')
    .eq('user_id', userId)
    .eq('language_code', language)
    .maybeSingle();

  if (error || !data) return null;

  const { data: signed, error: signError } = await supabase.storage
    .from('voice-references')
    .createSignedUrl(data.storage_path, 3600);

  if (signError || !signed) return null;
  return signed.signedUrl;
}
