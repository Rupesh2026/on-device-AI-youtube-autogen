'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import Sidebar from '@/components/dashboard/Sidebar';
import {
  CalendarDays, RefreshCw, ArrowRight, X,
  Loader2, Film, CheckCircle2, AlertCircle, Sparkles,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────

interface RoadmapItem {
  id: string;
  roadmap_id: string;
  day: number;
  hook: string | null;
  angle: string | null;
  cta: string | null;
  status: 'pending' | 'generating' | 'done' | 'failed';
  video_job_id: string | null;
}

interface Roadmap {
  id: string;
  topic: string;
  created_at: string;
}

// ─── Status badge ─────────────────────────────────────────────────────

const STATUS_STYLES: Record<string, string> = {
  pending:    'text-[#555] bg-[#1C1C1C] border-[#2A2A2A]',
  generating: 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/25',
  done:       'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  failed:     'text-red-400 bg-red-500/10 border-red-500/20',
};

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending', generating: 'Generating', done: 'Done', failed: 'Failed',
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLES[status] ?? STATUS_STYLES.pending;
  return (
    <span className={`text-[9px] font-medium uppercase tracking-wide px-1.5 py-0.5 rounded-md border ${s} ${
      status === 'generating' ? 'animate-pulse' : ''
    }`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

// ─── Day card ─────────────────────────────────────────────────────────

function DayCard({
  item, selected, onClick,
}: { item: RoadmapItem; selected: boolean; onClick: () => void }) {
  const hasContent = !!item.hook;
  return (
    <button
      onClick={onClick}
      className={`w-full text-left p-3.5 rounded-xl border transition-all ${
        selected
          ? 'border-[#F59E0B]/40 bg-[#1C1810]'
          : 'border-[#222] bg-[#141414] hover:border-[#333] hover:bg-[#1A1A1A]'
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-mono text-[#444]">Day {item.day}</span>
        <StatusBadge status={item.status} />
      </div>

      {hasContent ? (
        <>
          <p className="text-[11px] font-semibold text-[#F0EDE8] leading-snug line-clamp-2 mb-1.5">
            {item.hook}
          </p>
          <p className="text-[10px] text-[#555] line-clamp-1">{item.angle}</p>
        </>
      ) : (
        <div className="space-y-1.5 mt-1">
          <div className="h-2 bg-[#1C1C1C] rounded w-full animate-pulse" />
          <div className="h-2 bg-[#1C1C1C] rounded w-4/5 animate-pulse" />
          <div className="h-2 bg-[#1C1C1C] rounded w-3/5 animate-pulse" />
        </div>
      )}
    </button>
  );
}

// ─── Detail panel ─────────────────────────────────────────────────────

function DetailPanel({
  item,
  userId,
  onClose,
  onJobCreated,
}: {
  item: RoadmapItem | null;
  userId: string;
  onClose: () => void;
  onJobCreated: (itemId: string) => void;
}) {
  const router = useRouter();
  const [launching, setLaunching]           = useState(false);
  const [err, setErr]                       = useState<string | null>(null);
  const [durationMinutes, setDurationMinutes] = useState(1);

  useEffect(() => { setErr(null); setLaunching(false); setDurationMinutes(1); }, [item?.id]);

  async function handleGenerate() {
    if (!item) return;
    setLaunching(true);
    setErr(null);
    try {
      const topic = [item.hook, item.angle].filter(Boolean).join(' — ');
      const res = await fetch('/api/roadmap/generate', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ roadmapItemId: item.id, topic, userId, durationMinutes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Failed');
      onJobCreated(item.id);
      router.push('/dashboard');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error');
      setLaunching(false);
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] transition-opacity ${
          item ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
      />

      {/* Panel */}
      <div className={`fixed right-0 inset-y-0 z-50 w-[420px] bg-[#141414] border-l border-[#222] flex flex-col transition-transform duration-300 ${
        item ? 'translate-x-0' : 'translate-x-full'
      }`}>
        {item && (
          <>
            {/* Panel header */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-[#222]">
              <div>
                <p className="text-xs font-mono text-[#444] mb-0.5">Day {item.day}</p>
                <StatusBadge status={item.status} />
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#555] hover:text-[#F0EDE8] hover:bg-[#1C1C1C] transition-colors"
              >
                <X size={15} />
              </button>
            </div>

            {/* Panel content */}
            <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
              {item.hook ? (
                <>
                  <div>
                    <p className="text-[10px] font-medium text-[#444] uppercase tracking-widest mb-2">Hook</p>
                    <p className="text-sm font-semibold text-[#F0EDE8] leading-relaxed">{item.hook}</p>
                  </div>

                  {item.angle && (
                    <div>
                      <p className="text-[10px] font-medium text-[#444] uppercase tracking-widest mb-2">Angle</p>
                      <p className="text-sm text-[#888880] leading-relaxed">{item.angle}</p>
                    </div>
                  )}

                  {item.cta && (
                    <div>
                      <p className="text-[10px] font-medium text-[#444] uppercase tracking-widest mb-2">
                        Call to Action
                      </p>
                      <p className="text-sm text-[#888880] leading-relaxed">{item.cta}</p>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center justify-center h-40 text-center">
                  <Loader2 size={20} className="text-[#333] animate-spin mb-3" />
                  <p className="text-sm text-[#555]">Content is being generated…</p>
                </div>
              )}

              {err && (
                <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
                  <AlertCircle size={14} className="text-red-400 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-red-400">{err}</p>
                </div>
              )}
            </div>

            {/* Panel footer */}
            <div className="px-6 py-5 border-t border-[#222] space-y-4">
              {item.status === 'done' ? (
                <div className="flex items-center gap-2 text-sm text-emerald-400">
                  <CheckCircle2 size={15} /> Video generated
                </div>
              ) : item.status === 'generating' ? (
                <div className="flex items-center gap-2 text-sm text-[#F59E0B]">
                  <Loader2 size={14} className="animate-spin" /> Pipeline running…
                </div>
              ) : (
                <>
                  {/* Duration picker */}
                  <div>
                    <p className="text-[10px] font-medium text-[#444] uppercase tracking-widest mb-2">Video length</p>
                    <div className="flex gap-1.5 flex-wrap">
                      {[1, 2, 3, 6, 10].map((m) => (
                        <button
                          key={m}
                          onClick={() => setDurationMinutes(m)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            durationMinutes === m
                              ? 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#F59E0B]'
                              : 'bg-[#1A1A1A] border-[#2A2A2A] text-[#666] hover:border-[#3A3A3A] hover:text-[#999]'
                          }`}
                        >
                          {m} min
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={handleGenerate}
                    disabled={launching || !item.hook}
                    className="w-full flex items-center justify-center gap-2 bg-[#F59E0B] text-[#0B0B0B] px-5 py-3 rounded-xl text-sm font-semibold hover:bg-[#FBBF24] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    {launching ? (
                      <><Loader2 size={14} className="animate-spin" /> Starting…</>
                    ) : (
                      <><Film size={14} /> Generate {durationMinutes}min Video <ArrowRight size={13} /></>
                    )}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}

// ─── Empty state ──────────────────────────────────────────────────────

function EmptyState({
  onGenerate, generating, error, topicValue, onTopicChange,
}: {
  onGenerate: () => void;
  generating: boolean;
  error: string | null;
  topicValue: string;
  onTopicChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center h-[60vh]">
      <div className="w-full max-w-sm text-center">
        <div className="w-16 h-16 bg-[#1C1C1C] rounded-2xl flex items-center justify-center mb-5 mx-auto">
          <CalendarDays size={24} className="text-[#444]" />
        </div>
        <h2 className="font-display font-bold text-[#F0EDE8] text-lg mb-2">No roadmap yet</h2>
        <p className="text-sm text-[#888880] mb-6">
          Generate your 30-day content calendar. The AI creates a unique hook and angle for every day.
        </p>

        <input
          type="text"
          value={topicValue}
          onChange={(e) => onTopicChange(e.target.value)}
          placeholder="Content topic, e.g. AI productivity…"
          className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-4 py-3 text-sm text-[#F0EDE8] placeholder-[#444] outline-none focus:border-[#F59E0B]/50 focus:ring-1 focus:ring-[#F59E0B]/20 transition-all mb-3"
        />

        {error && (
          <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 mb-3 text-left">
            <AlertCircle size={14} className="text-red-400 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-red-400">{error}</p>
          </div>
        )}

        <button
          onClick={onGenerate}
          disabled={generating || !topicValue.trim()}
          className="w-full flex items-center justify-center gap-2 bg-[#F59E0B] text-[#0B0B0B] px-6 py-3 rounded-xl text-sm font-semibold hover:bg-[#FBBF24] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {generating ? (
            <><Loader2 size={14} className="animate-spin" /> Starting…</>
          ) : (
            <><Sparkles size={14} /> Generate Roadmap</>
          )}
        </button>

        <p className="text-[11px] text-[#333] mt-4">
          Requires the worker + Ollama to be running locally.
        </p>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────

export default function RoadmapPage() {
  const [roadmap, setRoadmap]         = useState<Roadmap | null>(null);
  const [items, setItems]             = useState<RoadmapItem[]>([]);
  const [selected, setSelected]       = useState<RoadmapItem | null>(null);
  const [userId, setUserId]           = useState('');
  const [topic, setTopic]             = useState('');
  const [loadingPage, setLoadingPage]             = useState(true);
  const [generatingRoadmap, setGeneratingRoadmap] = useState(false);
  const [generateError, setGenerateError]         = useState<string | null>(null);
  const [topicInput, setTopicInput]               = useState('');
  const [emptyRoadmap, setEmptyRoadmap]           = useState(false); // roadmap row exists but has no items
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Fetch ─────────────────────────────────────────────────────────

  const fetchRoadmap = useCallback(async (uid: string) => {
    // Fetch most recent roadmap for this user
    const { data: rm } = await supabase
      .from('roadmaps')
      .select('id, topic, created_at')
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!rm) { setRoadmap(null); setItems([]); return; }

    setRoadmap(rm);

    const { data: its } = await supabase
      .from('roadmap_items')
      .select('id, roadmap_id, day, hook, angle, cta, status, video_job_id')
      .eq('roadmap_id', rm.id)
      .order('day', { ascending: true });

    setItems(its ?? []);
  }, []);

  // ── Initial load ──────────────────────────────────────────────────

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      // Also grab topic from profile for roadmap generation
      const { data: profile } = await supabase
        .from('profiles')
        .select('topic')
        .eq('id', user.id)
        .maybeSingle();
      if (profile?.topic) {
        setTopic(profile.topic);
        setTopicInput(profile.topic);
      }

      await fetchRoadmap(user.id);
      setLoadingPage(false);
      // Detect stale empty roadmap after load completes (set below via effect)
    })();
  }, [fetchRoadmap]);

  // ── Detect stale empty roadmap ───────────────────────────────────
  // If a roadmap row exists but has 0 items and we're not mid-generation,
  // the previous generation failed — show retry UI instead of infinite spinner.
  useEffect(() => {
    if (!loadingPage && !generatingRoadmap && roadmap && items.length === 0) {
      setEmptyRoadmap(true);
    } else {
      setEmptyRoadmap(false);
    }
  }, [loadingPage, generatingRoadmap, roadmap, items.length]);

  // ── Polling for in-progress items ─────────────────────────────────

  useEffect(() => {
    const hasGenerating = items.some((i) => i.status === 'generating');
    const allPending    = items.length > 0 && items.every((i) => i.status === 'pending' && !i.hook);

    if (hasGenerating || allPending) {
      if (!pollRef.current) {
        pollRef.current = setInterval(() => {
          if (userId) fetchRoadmap(userId);
        }, 4000);
      }
    } else {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    }
    return () => {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    };
  }, [items, userId, fetchRoadmap]);

  // Keep selected item fresh when items update
  useEffect(() => {
    if (selected) {
      const fresh = items.find((i) => i.id === selected.id);
      if (fresh) setSelected(fresh);
    }
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Generate roadmap ─────────────────────────────────────────────

  async function handleGenerateRoadmap() {
    const effectiveTopic = topicInput.trim() || topic.trim();
    if (!userId || !effectiveTopic) {
      setGenerateError('Enter a topic first.');
      return;
    }
    setGeneratingRoadmap(true);
    setGenerateError(null);
    setEmptyRoadmap(false);

    // Delete stale empty roadmap row so the API can insert a fresh one
    if (roadmap && items.length === 0) {
      await supabase.from('roadmaps').delete().eq('id', roadmap.id);
      setRoadmap(null);
      setItems([]);
    }

    try {
      const res = await fetch('/api/roadmap', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ userId, topic: effectiveTopic }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({})) as { error?: string };
        setGenerateError(data.error ?? 'Failed to generate roadmap.');
        setGeneratingRoadmap(false);
        return;
      }

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });

        // SSE events are separated by \n\n
        const parts = buf.split('\n\n');
        buf = parts.pop() ?? '';

        for (const part of parts) {
          const dataLine = part.split('\n').find((l) => l.startsWith('data: '));
          if (!dataLine) continue;
          try {
            const event = JSON.parse(dataLine.slice(6)) as {
              type: string;
              roadmapId?: string;
              item?: RoadmapItem;
              error?: string;
            };

            if (event.type === 'start' && event.roadmapId) {
              setRoadmap({ id: event.roadmapId, topic: effectiveTopic, created_at: new Date().toISOString() });
              setItems([]);
            } else if (event.type === 'item' && event.item) {
              setItems((prev) => {
                const idx = prev.findIndex((i) => i.day === event.item!.day);
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = event.item!;
                  return next;
                }
                return [...prev, event.item!];
              });
            } else if (event.type === 'done') {
              setGeneratingRoadmap(false);
            } else if (event.type === 'error') {
              setGenerateError(event.error ?? 'Generation failed.');
              setGeneratingRoadmap(false);
            }
          } catch { /* skip malformed events */ }
        }
      }
    } catch (e) {
      setGenerateError(e instanceof Error ? e.message : 'Network error');
      setGeneratingRoadmap(false);
    }
  }


  // ── Roadmap item generated ────────────────────────────────────────

  function handleJobCreated(itemId: string) {
    setItems((prev) =>
      prev.map((i) => i.id === itemId ? { ...i, status: 'generating' } : i),
    );
  }

  // ── Derived ──────────────────────────────────────────────────────

  const doneCount       = items.filter((i) => i.status === 'done').length;
  const generatingCount = items.filter((i) => i.status === 'generating').length;
  const hasContent      = items.some((i) => !!i.hook);

  // Always show 30 slots when a roadmap exists; slots without data stay as skeletons
  const dayMap = useMemo(() => new Map(items.map((i) => [i.day, i])), [items]);
  const displayItems: (RoadmapItem | null)[] = roadmap
    ? Array.from({ length: 30 }, (_, i) => dayMap.get(i + 1) ?? null)
    : [];

  // ─────────────────────────────────────────────────────────────────

  if (loadingPage) {
    return (
      <div className="flex min-h-screen bg-[#0B0B0B] font-sans">
        <Sidebar />
        <main className="ml-56 flex-1 flex items-center justify-center">
          <Loader2 size={22} className="text-[#444] animate-spin" />
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#0B0B0B] font-sans">
      <Sidebar />

      <main className="ml-56 flex-1 min-h-screen flex flex-col">
        {/* Header */}
        <header className="sticky top-0 z-30 bg-[#0B0B0B]/90 backdrop-blur-md border-b border-[#222] px-8 py-4 flex items-center justify-between">
          <div>
            <h1 className="font-display font-bold text-[#F0EDE8] text-base">30-Day Roadmap</h1>
            {roadmap && (
              <p className="text-xs text-[#888880] mt-0.5 truncate max-w-xs">
                {roadmap.topic}
              </p>
            )}
          </div>

          {roadmap && (
            <div className="flex items-center gap-4">
              {/* Progress summary */}
              <div className="hidden md:flex items-center gap-3 text-xs text-[#555]">
                {generatingRoadmap ? (
                  <>
                    <Loader2 size={11} className="text-[#F59E0B] animate-spin" />
                    <span className="text-[#F59E0B] font-medium">{items.length}</span>
                    <span>/ 30 days generated…</span>
                  </>
                ) : (
                  <>
                    <span className="text-emerald-400 font-medium">{doneCount}</span> done
                    {generatingCount > 0 && (
                      <><span className="text-[#F59E0B] font-medium">{generatingCount}</span> running</>
                    )}
                    <span>/ 30</span>
                  </>
                )}
              </div>

              <button
                onClick={handleGenerateRoadmap}
                disabled={generatingRoadmap}
                className="flex items-center gap-2 bg-[#1C1C1C] border border-[#2A2A2A] rounded-xl px-4 py-2 text-sm font-medium text-[#888880] hover:text-[#F0EDE8] hover:border-[#3A3A3A] disabled:opacity-40 transition-colors"
              >
                <RefreshCw size={13} className={generatingRoadmap ? 'animate-spin' : ''} />
                Regenerate
              </button>
            </div>
          )}
        </header>

        {/* Body */}
        <div className="flex-1 px-8 py-8">
          {!roadmap ? (
            <EmptyState
              onGenerate={handleGenerateRoadmap}
              generating={generatingRoadmap}
              error={generateError}
              topicValue={topicInput}
              onTopicChange={setTopicInput}
            />
          ) : (
            <>
              {/* Empty roadmap — previous generation failed, offer retry */}
              {emptyRoadmap && !generatingRoadmap && (
                <div className="flex flex-col items-center justify-center h-[55vh] text-center">
                  <div className="w-full max-w-sm">
                    <div className="w-14 h-14 bg-red-500/10 rounded-2xl flex items-center justify-center mb-5 mx-auto">
                      <AlertCircle size={22} className="text-red-400" />
                    </div>
                    <h2 className="font-display font-bold text-[#F0EDE8] text-lg mb-2">
                      Generation incomplete
                    </h2>
                    <p className="text-sm text-[#888880] mb-6">
                      The roadmap was started but Ollama didn't finish. Make sure Ollama is running, then try again.
                    </p>
                    <input
                      type="text"
                      value={topicInput}
                      onChange={(e) => setTopicInput(e.target.value)}
                      placeholder={roadmap?.topic ?? 'Content topic…'}
                      className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-4 py-3 text-sm text-[#F0EDE8] placeholder-[#444] outline-none focus:border-[#F59E0B]/50 focus:ring-1 focus:ring-[#F59E0B]/20 transition-all mb-3"
                    />
                    {generateError && (
                      <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 mb-3 text-left">
                        <AlertCircle size={13} className="text-red-400 flex-shrink-0 mt-0.5" />
                        <p className="text-xs text-red-400">{generateError}</p>
                      </div>
                    )}
                    <button
                      onClick={handleGenerateRoadmap}
                      disabled={generatingRoadmap}
                      className="w-full flex items-center justify-center gap-2 bg-[#F59E0B] text-[#0B0B0B] px-6 py-3 rounded-xl text-sm font-semibold hover:bg-[#FBBF24] disabled:opacity-40 transition-colors"
                    >
                      {generatingRoadmap
                        ? <><Loader2 size={14} className="animate-spin" /> Generating…</>
                        : <><RefreshCw size={14} /> Retry Generation</>}
                    </button>
                  </div>
                </div>
              )}

              {generateError && (
                <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/20 rounded-xl px-5 py-3.5 mb-6">
                  <AlertCircle size={14} className="text-red-400 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-red-400">{generateError}</p>
                </div>
              )}

              {/* 30-day grid — only render when items exist or generating */}
              {!emptyRoadmap && <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {displayItems.length > 0 ? (
                  displayItems.map((item, idx) =>
                    item ? (
                      <DayCard
                        key={item.id}
                        item={item}
                        selected={selected?.id === item.id}
                        onClick={() => setSelected(item)}
                      />
                    ) : (
                      // Skeleton placeholder while this day is being generated
                      <div key={idx} className="p-3.5 rounded-xl border border-[#1C1C1C] bg-[#141414]">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-mono text-[#333]">Day {idx + 1}</span>
                          <div className="h-3.5 bg-[#1C1C1C] rounded w-12 animate-pulse" />
                        </div>
                        <div className="space-y-1.5">
                          <div className="h-2 bg-[#1C1C1C] rounded w-full animate-pulse" />
                          <div className="h-2 bg-[#1C1C1C] rounded w-4/5 animate-pulse" />
                          <div className="h-2 bg-[#1C1C1C] rounded w-3/5 animate-pulse" />
                        </div>
                      </div>
                    )
                  )
                ) : (
                  // No items from DB yet — show 30 skeletons
                  Array.from({ length: 30 }, (_, i) => (
                    <div key={i} className="p-3.5 rounded-xl border border-[#1C1C1C] bg-[#141414]">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] font-mono text-[#333]">Day {i + 1}</span>
                        <div className="h-3.5 bg-[#1C1C1C] rounded w-12 animate-pulse" />
                      </div>
                      <div className="space-y-1.5">
                        <div className="h-2 bg-[#1C1C1C] rounded w-full animate-pulse" />
                        <div className="h-2 bg-[#1C1C1C] rounded w-4/5 animate-pulse" />
                        <div className="h-2 bg-[#1C1C1C] rounded w-3/5 animate-pulse" />
                      </div>
                    </div>
                  ))
                )}
              </div>}
            </>
          )}
        </div>
      </main>

      {/* Detail panel */}
      <DetailPanel
        item={selected}
        userId={userId}
        onClose={() => setSelected(null)}
        onJobCreated={handleJobCreated}
      />
    </div>
  );
}
