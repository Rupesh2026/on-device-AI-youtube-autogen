import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

const OLLAMA_URL   = process.env.OLLAMA_URL   || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'gemma4:e2b';

const PROMPT = (topic: string) =>
  `You are a viral content strategist. Create a 30-day YouTube Shorts content roadmap about "${topic}".

For each of the 30 days return exactly ONE JSON object with these keys:
- "day": integer 1-30
- "hook": a punchy one-sentence hook that stops the scroll (max 15 words)
- "angle": the unique perspective or argument for this video (1-2 sentences)
- "cta": a short call-to-action for the end of the video (max 10 words)

Return ONLY a valid JSON array of exactly 30 objects, no markdown, no extra text.
Example format: [{"day":1,"hook":"...","angle":"...","cta":"..."},...]`;

interface RoadmapItemRaw {
  day: number;
  hook: string;
  angle: string;
  cta: string;
}

function extractNextObject(text: string): { obj: RoadmapItemRaw | null; rest: string } {
  const start = text.indexOf('{');
  if (start === -1) return { obj: null, rest: text };

  let depth = 0;
  let inStr = false;
  let esc = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (esc) { esc = false; continue; }
    if (ch === '\\') { esc = true; continue; }
    if (ch === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          const obj = JSON.parse(text.slice(start, i + 1)) as RoadmapItemRaw;
          if (obj.day && obj.hook) return { obj, rest: text.slice(i + 1) };
        } catch { /* skip malformed */ }
        return { obj: null, rest: text.slice(i + 1) };
      }
    }
  }
  return { obj: null, rest: text.slice(start) };
}

export async function POST(req: NextRequest) {
  let body: { userId?: string; topic?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const { userId, topic } = body;

  if (!userId || !topic?.trim()) {
    return NextResponse.json({ error: 'userId and topic are required' }, { status: 400 });
  }

  const enc = new TextEncoder();
  function sse(obj: Record<string, unknown>) {
    return enc.encode(`data: ${JSON.stringify(obj)}\n\n`);
  }

  const stream = new ReadableStream({
    async start(controller) {
      try {
        await supabase
          .from('profiles')
          .upsert({ id: userId, topic: topic!.trim(), onboarding_completed: false }, { onConflict: 'id' });

        const { data: roadmap, error: rmErr } = await supabase
          .from('roadmaps')
          .insert({ user_id: userId, topic: topic!.trim() })
          .select('id')
          .single();

        if (rmErr || !roadmap) {
          controller.enqueue(sse({ type: 'error', error: rmErr?.message ?? 'Failed to create roadmap' }));
          controller.close();
          return;
        }

        controller.enqueue(sse({ type: 'start', roadmapId: roadmap.id }));

        let ollamaRes: Response;
        try {
          ollamaRes = await fetch(`${OLLAMA_URL}/api/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model:  OLLAMA_MODEL,
              prompt: PROMPT(topic!.trim()),
              format: 'json',
              stream: true,
            }),
            signal: AbortSignal.timeout(1_800_000), // 30-min ceiling
          });
        } catch (e) {
          await supabase.from('roadmaps').delete().eq('id', roadmap.id);
          controller.enqueue(sse({
            type: 'error',
            error: `Ollama unreachable: ${e instanceof Error ? e.message : String(e)}. Make sure Ollama is running with model "${OLLAMA_MODEL}".`,
          }));
          controller.close();
          return;
        }

        if (!ollamaRes.ok) {
          const errText = await ollamaRes.text();
          await supabase.from('roadmaps').delete().eq('id', roadmap.id);
          controller.enqueue(sse({
            type: 'error',
            error: `Ollama returned ${ollamaRes.status}: ${errText}. Make sure Ollama is running with model "${OLLAMA_MODEL}".`,
          }));
          controller.close();
          return;
        }

        const reader = ollamaRes.body!.getReader();
        const dec = new TextDecoder();
        let itemBuf = '';
        let linesBuf = '';
        let insertedCount = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          linesBuf += dec.decode(value, { stream: true });
          const newline = linesBuf.lastIndexOf('\n');
          if (newline === -1) continue;

          const complete = linesBuf.slice(0, newline + 1);
          linesBuf = linesBuf.slice(newline + 1);

          for (const line of complete.split('\n')) {
            if (!line.trim()) continue;
            try {
              const chunk = JSON.parse(line) as { response?: string };
              if (chunk.response) itemBuf += chunk.response;
            } catch { /* skip non-JSON lines */ }
          }

          // Extract and insert complete day objects as they accumulate
          while (true) {
            const { obj, rest } = extractNextObject(itemBuf);
            if (!obj) break;
            itemBuf = rest;
            if (insertedCount >= 30) continue; // cap at 30

            const { data: inserted } = await supabase
              .from('roadmap_items')
              .insert({
                roadmap_id: roadmap.id,
                day:        Number(obj.day),
                hook:       obj.hook  ?? '',
                angle:      obj.angle ?? '',
                cta:        obj.cta   ?? '',
                status:     'pending',
              })
              .select('id, roadmap_id, day, hook, angle, cta, status, video_job_id')
              .single();

            if (inserted) {
              insertedCount++;
              controller.enqueue(sse({ type: 'item', item: inserted }));
            }
          }
        }

        controller.enqueue(sse({ type: 'done', count: insertedCount }));
      } catch (e) {
        controller.enqueue(sse({ type: 'error', error: e instanceof Error ? e.message : 'Unknown error' }));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type':     'text/event-stream',
      'Cache-Control':    'no-cache, no-transform',
      'Connection':       'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
