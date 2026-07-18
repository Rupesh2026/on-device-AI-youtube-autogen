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

const LANGUAGE_MAP: Record<string, string> = { en: 'en', es: 'es', fr: 'fr', de: 'de', it: 'it', pt: 'pt', hi: 'hi' };

// Ordered keyword→category heuristic. First match wins; falls back to '22'
// (People & Blogs), the same default this pipeline hardcoded before. This is
// a best-effort classification aid, not a correctness guarantee — category
// IDs are the standard/stable US-region YouTube videoCategories ids.
const CATEGORY_KEYWORDS: Array<{ id: string; keywords: RegExp }> = [
  { id: '27', keywords: /\b(learn|education|how to|tutorial|explain|study|lesson)\b/i },  // Education
  { id: '26', keywords: /\b(diy|life ?hack|style|beauty|makeup|fashion|routine)\b/i },     // Howto & Style
  { id: '28', keywords: /\b(tech|technology|ai|gadget|software|science)\b/i },             // Science & Technology
  { id: '20', keywords: /\b(game|gaming|gamer|playthrough)\b/i },                          // Gaming
  { id: '17', keywords: /\b(sport|fitness|workout|training|athlete)\b/i },                 // Sports
  { id: '25', keywords: /\b(news|politics|current events|breaking)\b/i },                  // News & Politics
  { id: '24', keywords: /\b(story|storytime|drama|movie|celebrity)\b/i },                  // Entertainment
];

function inferCategoryId(title: string, description: string, tags: string[]): string {
  const haystack = `${title} ${description} ${tags.join(' ')}`.toLowerCase();
  for (const { id, keywords } of CATEGORY_KEYWORDS) if (keywords.test(haystack)) return id;
  return '22';
}

export async function uploadToYouTube(
  userId: string,
  filePath: string,
  title: string,
  description: string,
  tags: string[],
  isShort = false,
  language = 'en',
): Promise<UploadResult> {
  const auth = await getOAuth2Client(userId);
  const youtube = google.youtube({ version: 'v3', auth });

  const videoTitle = isShort ? `${title} #Shorts` : title;
  const lang = LANGUAGE_MAP[language] ?? 'en';

  const res = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title: videoTitle,
        description: `${description}\n\n${isShort ? '#Shorts ' : ''}${tags.map(t => `#${t}`).join(' ')}`,
        tags: [...tags, isShort ? 'shorts' : 'youtube'],
        categoryId: inferCategoryId(title, description, tags),
        defaultLanguage: lang,
        defaultAudioLanguage: lang,
      },
      status: {
        privacyStatus: 'public',
        selfDeclaredMadeForKids: false,
        embeddable: true,
        publicStatsViewable: true,
        license: 'youtube',
        // Real, documented Data API v3 field (added Oct 2024) for disclosing
        // AI-generated/altered content. Every video from this pipeline is
        // AI-scripted, AI-voiced, and AI-assembled, so this is always true —
        // it's a disclosure label, not a monetization/review-outcome signal.
        containsSyntheticMedia: true,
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
