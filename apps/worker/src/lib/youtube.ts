import { google } from 'googleapis';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

export const youtubeConfig = {
  clientId: process.env.YOUTUBE_CLIENT_ID!,
  clientSecret: process.env.YOUTUBE_CLIENT_SECRET!,
  redirectUri: process.env.YOUTUBE_REDIRECT_URI!,
  scopes: [
    'https://www.googleapis.com/auth/youtube.upload',
    'https://www.googleapis.com/auth/youtube.readonly',
  ],
};

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

async function getOAuth2Client(userId: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('youtube_accounts')
    .select('access_token, refresh_token')
    .eq('user_id', userId)
    .single();

  if (error || !data) throw new Error('YouTube account not connected for user ' + userId);

  const oauth2 = new google.auth.OAuth2(
    youtubeConfig.clientId,
    youtubeConfig.clientSecret,
    youtubeConfig.redirectUri
  );

  oauth2.setCredentials({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  });

  // Persist refreshed tokens automatically
  oauth2.on('tokens', async (tokens) => {
    await supabase
      .from('youtube_accounts')
      .update({
        access_token: tokens.access_token ?? data.access_token,
        refresh_token: tokens.refresh_token ?? data.refresh_token,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId);
  });

  return oauth2;
}

export interface UploadResult {
  id: string;
  url: string;
}

export async function uploadToYouTube(
  userId: string,
  filePath: string,
  title: string,
  description: string,
  tags: string[],
  isShort = false
): Promise<UploadResult> {
  const auth = await getOAuth2Client(userId);
  const youtube = google.youtube({ version: 'v3', auth });

  const videoTitle = isShort ? `${title} #Shorts` : title;

  const res = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title: videoTitle,
        description: `${description}\n\n${isShort ? '#Shorts ' : ''}${tags.map(t => `#${t}`).join(' ')}`,
        tags: [...tags, isShort ? 'shorts' : 'youtube'],
        categoryId: '22',
      },
      status: {
        privacyStatus: 'public',
        selfDeclaredMadeForKids: false,
      },
    },
    media: {
      body: fs.createReadStream(filePath),
    },
  });

  const videoId = res.data.id!;
  const url = isShort
    ? `https://youtube.com/shorts/${videoId}`
    : `https://youtube.com/watch?v=${videoId}`;

  return { id: videoId, url };
}

export async function storeYoutubeTokens(
  userId: string,
  tokens: { access_token: string; refresh_token: string }
) {
  const supabase = getSupabase();
  const { error } = await supabase
    .from('youtube_accounts')
    .upsert({
      user_id: userId,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      updated_at: new Date().toISOString(),
    });
  if (error) throw error;
}
