import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const SUPPORTED_LANGS = ['en', 'es', 'fr', 'de', 'it', 'pt', 'hi'];

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function resolveUser(req: NextRequest): Promise<string | null> {
  const auth = req.headers.get('authorization');
  if (auth?.startsWith('Bearer ')) {
    const { data: { user } } = await supabase.auth.getUser(auth.slice(7));
    if (user) return user.id;
  }
  return null;
}

// GET /api/voice-clone — list all voice clones for the authenticated user
export async function GET(req: NextRequest) {
  const userId = await resolveUser(req);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data, error } = await supabase
    .from('voice_clones')
    .select('language_code, storage_url, duration_secs, recorded_at')
    .eq('user_id', userId)
    .order('language_code');

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ clones: data ?? [] });
}

// POST /api/voice-clone — upload a new voice recording
// Body: multipart/form-data with fields: wav (File) + language (string)
export async function POST(req: NextRequest) {
  const userId = await resolveUser(req);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
  }

  const wavFile = formData.get('wav') as File | null;
  const language = formData.get('language') as string | null;

  if (!wavFile || !language) {
    return NextResponse.json({ error: 'wav and language are required' }, { status: 400 });
  }
  if (!SUPPORTED_LANGS.includes(language)) {
    return NextResponse.json({ error: `Unsupported language: ${language}` }, { status: 400 });
  }

  const wavBuffer = Buffer.from(await wavFile.arrayBuffer());
  const storagePath = `${userId}/${language}.wav`;

  // Upload to Supabase Storage (upsert — overwrites previous recording for this language)
  const { error: uploadError } = await supabase.storage
    .from('voice-references')
    .upload(storagePath, wavBuffer, {
      contentType: 'audio/wav',
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }

  // Get the storage URL (private — workers use signed URLs)
  const storageUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/voice-references/${storagePath}`;

  // Upsert voice_clones record
  const { error: dbError } = await supabase
    .from('voice_clones')
    .upsert(
      {
        user_id: userId,
        language_code: language,
        storage_path: storagePath,
        storage_url: storageUrl,
        recorded_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,language_code' },
    );

  if (dbError) {
    return NextResponse.json({ error: dbError.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, language, storage_path: storagePath });
}

// DELETE /api/voice-clone?language=en — remove a voice clone
export async function DELETE(req: NextRequest) {
  const userId = await resolveUser(req);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const language = req.nextUrl.searchParams.get('language');
  if (!language || !SUPPORTED_LANGS.includes(language)) {
    return NextResponse.json({ error: 'Valid language param required' }, { status: 400 });
  }

  const storagePath = `${userId}/${language}.wav`;
  await supabase.storage.from('voice-references').remove([storagePath]);
  await supabase.from('voice_clones').delete()
    .eq('user_id', userId).eq('language_code', language);

  return NextResponse.json({ success: true });
}
