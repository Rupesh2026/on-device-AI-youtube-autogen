import { VideoJob } from '@reelforge/shared';
import { updateJobStatus, supabase } from '@reelforge/db';
import ollama from 'ollama';

export async function generateRoadmap(userId: string, topic: string, existingRoadmapId?: string) {
  console.log(`Generating 30-day roadmap for topic: ${topic}`);

  const prompt = `Act as a viral content strategist. Create a 30-day content roadmap for a YouTube Shorts channel about ${topic}.
  For each day, provide:
  1. A viral hook.
  2. A core content angle.
  3. A suggested CTA.

  Return the response as a JSON array of 30 objects:
  [{"day": 1, "hook": "...", "angle": "...", "cta": "..."}]`;

  try {
    const response = await ollama.generate({
      model: process.env.OLLAMA_MODEL || 'gemma4:e2b',
      prompt: prompt,
      format: 'json',
    });

    const roadmap = JSON.parse(response.response);

    // Use pre-created roadmap row if provided (created by the API route),
    // otherwise insert a new one (backward compat with direct worker calls)
    let roadmapId = existingRoadmapId;
    if (!roadmapId) {
      const { data: roadmapData, error: roadmapError } = await supabase
        .from('roadmaps')
        .insert({ user_id: userId, topic })
        .select()
        .single();
      if (roadmapError) throw roadmapError;
      roadmapId = roadmapData.id;
    }
    const items = roadmap.map((item: any) => ({
      roadmap_id: roadmapId,
      day: item.day,
      hook: item.hook,
      angle: item.angle,
      cta: item.cta,
      status: 'pending'
    }));

    const { error: itemsError } = await supabase
      .from('roadmap_items')
      .insert(items);

    if (itemsError) throw itemsError;

    return roadmap;
  } catch (e: any) {
    console.error('Roadmap generation failed', e);
    throw new Error(`AI Roadmap Error: ${e.message}`);
  }
}
