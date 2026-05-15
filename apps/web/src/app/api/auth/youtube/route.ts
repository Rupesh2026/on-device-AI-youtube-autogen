import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';

export async function GET() {
  const authUrl = [
    'https://accounts.google.com/o/oauth2/v2/auth',
    `?client_id=${process.env.YOUTUBE_CLIENT_ID}`,
    `&redirect_uri=${process.env.YOUTUBE_REDIRECT_URI}`,
    '&response_type=code',
    '&scope=https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
    '&access_type=offline&prompt=consent',
  ].join('');
  return Response.redirect(authUrl);
}

export async function POST(req: NextRequest) {
  const { code, userId } = await req.json();

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      client_id: process.env.YOUTUBE_CLIENT_ID,
      client_secret: process.env.YOUTUBE_CLIENT_SECRET,
      redirect_uri: process.env.YOUTUBE_REDIRECT_URI,
      grant_type: 'authorization_code',
    }),
  });
  const tokens = await tokenRes.json();

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
  await supabase.from('youtube_accounts').upsert({
    user_id: userId,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
  });

  return Response.json({ success: true });
}
