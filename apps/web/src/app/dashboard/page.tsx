'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { VideoJob } from '@reelforge/shared';
import ActivityFeed from '@/components/dashboard/ActivityFeed';
import Sidebar from '@/components/dashboard/Sidebar';
import {
  ArrowRight, Clock, Eye, Film, Upload,
  CheckCircle2, XCircle, Loader2, Plus, Check,
  Sparkles, X, CalendarDays,
} from 'lucide-react';

// ─── Constants ───────────────────────────────────────────────────────

const PIPELINE_STEPS = [
  { key: 'scripting',      label: 'Script'   },
  { key: 'tts',            label: 'Voice'    },
  { key: 'fetching_broll', label: 'B-Roll'   },
  { key: 'captions',       label: 'Captions' },
  { key: 'assembling',     label: 'Render'   },
  { key: 'uploading',      label: 'Upload'   },
];

const STATUS_ORDER = [
  'pending', 'scripting', 'tts', 'fetching_broll',
  'captions', 'assembling', 'uploading', 'completed', 'failed',
];

// Per-video voice override (Kokoro). Empty value = use the Settings default.
const VOICE_OPTIONS = [
  { value: '',           label: 'Default' },
  { value: 'af_heart',   label: 'Heart · US F' },
  { value: 'af_bella',   label: 'Bella · US F' },
  { value: 'am_michael', label: 'Michael · US M' },
  { value: 'am_fenrir',  label: 'Fenrir · US M' },
];

// Static (non-animated) caption presets — font/color/box, always rendered
// small and bottom-anchored with sizing computed per output format in
// apps/worker/src/lib/ffmpeg.ts (computeCaptionMetrics/CAPTION_STYLES).
const CAPTION_STYLE_OPTIONS = [
  { value: 'clean_white', label: 'Clean White' },
  { value: 'bold_yellow', label: 'Bold Yellow' },
  { value: 'bold_box',    label: 'Bold Box'    },
] as const;

function getStepState(
  stepKey: string,
  status: string | null,
): 'idle' | 'active' | 'done' | 'error' {
  if (!status) return 'idle';
  if (status === 'failed') return 'error';
  if (status === 'completed') return 'done';
  const si = STATUS_ORDER.indexOf(stepKey);
  const ci = STATUS_ORDER.indexOf(status);
  if (si < ci) return 'done';
  if (si === ci) return 'active';
  return 'idle';
}

// ─── Dashboard ───────────────────────────────────────────────────────

type DurationPreset = '15s' | '30s' | '60s' | '10m' | 'custom';
const PRESET_SECONDS: Record<Exclude<DurationPreset, 'custom'>, number> = { '15s': 15, '30s': 30, '60s': 60, '10m': 600 };
// Matches the top DURATION_BUCKETS ceiling in apps/worker/src/jobs/script.ts —
// raising this lets Custom cover in-between long-form durations (e.g. 240s)
// that don't have their own preset button.
const CUSTOM_MAX_SECONDS = 600;

export default function Dashboard() {
  const [topic, setTopic]                     = useState('');
  const [durationPreset, setDurationPreset]   = useState<DurationPreset>('60s');
  const [customSeconds, setCustomSeconds]     = useState(45);
  const [transitionType, setTransitionType]   = useState<'cut' | 'crossfade' | 'slide'>('cut');
  const [transitionDurationMs, setTransitionDurationMs] = useState(300);
  const [captionStyle, setCaptionStyle]       = useState<'clean_white' | 'bold_yellow' | 'bold_box'>('clean_white');
  const [musicEnabled, setMusicEnabled]       = useState(false);
  const [language, setLanguage]               = useState('en');
  const [voice, setVoice]                     = useState('');
  const [clonedLangs, setClonedLangs]         = useState<string[]>([]);
  const [currentUserId, setCurrentUserId]     = useState<string | null>(null);
  const [jobId, setJobId]                     = useState<string | null>(null);
  const [jobStatus, setJobStatus]           = useState<VideoJob['status'] | null>(null);
  const [jobError, setJobError]             = useState<string | null>(null);
  const [videoUrl, setVideoUrl]             = useState<string | null>(null);
  const [loading, setLoading]               = useState(false);
  const [todayStr, setTodayStr] = useState('');
  const [greeting, setGreeting] = useState('');
  const [showSetupBanner, setShowSetupBanner] = useState(false);

  // Single source of truth for the target duration — a plain derived const,
  // never its own useState, so the button UI and the POST body can never
  // drift out of sync with each other.
  const durationSeconds = durationPreset === 'custom'
    ? Math.min(CUSTOM_MAX_SECONDS, Math.max(5, customSeconds || 0))
    : PRESET_SECONDS[durationPreset];
  const isLongForm = durationSeconds > 180;

  useEffect(() => {
    const h = new Date().getHours();
    setGreeting(h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');
    setTodayStr(
      new Date().toLocaleDateString('en-US', {
        weekday: 'long', month: 'long', day: 'numeric',
      }),
    );
  }, []);

  // Show setup banner + load voice clones
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setCurrentUserId(user.id);

      const { data: profile } = await supabase
        .from('profiles')
        .select('onboarding_completed')
        .eq('id', user.id)
        .maybeSingle();
      if (!profile || !profile.onboarding_completed) setShowSetupBanner(true);

      const { data: clones } = await supabase
        .from('voice_clones')
        .select('language_code')
        .eq('user_id', user.id);
      if (clones) setClonedLangs(clones.map((c: any) => c.language_code));
    })();
  }, []);

  useEffect(() => {
    if (jobId) {
      const interval = setInterval(async () => {
        try {
          const res = await fetch(`/api/jobs/${jobId}`);
          if (!res.ok) return;
          const data = await res.json();
          setJobStatus(data.status);
          if (data.shorts_url) setVideoUrl(data.shorts_url);
          if (data.error) setJobError(data.error);
          if (data.status === 'completed' || data.status === 'failed') {
            setLoading(false);
            clearInterval(interval);
          }
        } catch {
          // transient network error — keep polling
        }
      }, 2000);
      return () => clearInterval(interval);
    }
  }, [jobId]);

  async function handleGenerate() {
    if (!topic.trim()) return;
    setLoading(true);
    try {
      const res = await fetch('/api/jobs/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic, language, voice: voice || undefined, userId: currentUserId,
          durationSeconds, transitionType, transitionDurationMs, captionStyle, musicEnabled,
        }),
      });
      const data = await res.json();
      if (res.ok && data.job) {
        setJobId(data.job.id);
        setJobStatus(data.job.status);
      } else {
        throw new Error(data.error ?? 'Failed to create job');
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to create job');
      setLoading(false);
    }
  }

  function handleReset() {
    setJobId(null);
    setVideoUrl(null);
    setJobStatus(null);
    setJobError(null);
    setTopic('');
    setDurationPreset('60s');
    setCustomSeconds(45);
    setTransitionType('cut');
    setTransitionDurationMs(300);
    setCaptionStyle('clean_white');
    setMusicEnabled(false);
    setLanguage('en');
    setVoice('');
  }

  return (
    <div className="flex min-h-screen bg-[#F5F4EF] font-sans">
      <Sidebar />

      <main className="ml-56 flex-1 min-h-screen flex flex-col">
        {/* Header */}
        <header className="sticky top-0 z-30 bg-[#F5F4EF]/90 backdrop-blur-md border-b border-[#DEDBCF] px-8 py-4 flex items-center justify-between">
          <div>
            <h1 className="font-display font-bold text-[#2D2A26] text-base">Dashboard</h1>
            {todayStr && <p className="text-xs text-[#8A8778] mt-0.5">{todayStr}</p>}
          </div>
          <button
            onClick={handleReset}
            className="flex items-center gap-2 bg-[#BD5B39] text-[#F5F4EF] px-4 py-2 rounded-lg text-sm font-semibold hover:bg-[#D97757] transition-colors"
          >
            <Plus size={14} /> New Video
          </button>
        </header>

        {/* Scrollable content */}
        <div className="flex-1 px-8 py-8 space-y-8 max-w-5xl w-full">

          {/* Greeting */}
          <div>
            <h2 className="font-display font-bold text-2xl text-[#2D2A26]">
              {greeting ? `${greeting}, Creator.` : 'Welcome back, Creator.'}
            </h2>
            <p className="text-[#8A8778] text-sm mt-1">
              Your AI pipeline is ready. What are we making today?
            </p>
          </div>

          {/* Setup banner — shown until onboarding is completed */}
          {showSetupBanner && (
            <div className="flex items-center justify-between gap-4 bg-[#FBEEE6] border border-[#BD5B39]/20 rounded-xl px-5 py-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-8 h-8 bg-[#BD5B39]/15 rounded-lg flex items-center justify-center flex-shrink-0">
                  <Sparkles size={14} className="text-[#BD5B39]" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#2D2A26]">Set up your channel for the full experience</p>
                  <p className="text-xs text-[#8A8778] mt-0.5">Add your Pexels key, pick a niche, and generate a 30-day roadmap.</p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <Link
                  href="/onboarding"
                  className="flex items-center gap-1.5 bg-[#BD5B39] text-[#F5F4EF] px-4 py-2 rounded-lg text-xs font-semibold hover:bg-[#D97757] transition-colors whitespace-nowrap"
                >
                  Set up <ArrowRight size={12} />
                </Link>
                <Link
                  href="/roadmap"
                  className="flex items-center gap-1.5 bg-[#EDEBE3] border border-[#DEDBCF] text-[#8A8778] px-4 py-2 rounded-lg text-xs font-medium hover:text-[#2D2A26] hover:border-[#C9C6B8] transition-colors whitespace-nowrap"
                >
                  <CalendarDays size={12} /> Roadmap
                </Link>
                <button
                  onClick={() => setShowSetupBanner(false)}
                  className="w-7 h-7 flex items-center justify-center text-[#8A8778] hover:text-[#8A8778] transition-colors"
                  aria-label="Dismiss"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {/* Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Generated',    value: '—', sub: 'all time',    icon: Film,   highlight: false },
              { label: 'Queue',        value: loading ? '1' : '0', sub: loading ? 'in progress' : 'idle', icon: Clock,  highlight: loading },
              { label: 'Published',    value: '—', sub: 'this week',   icon: Upload, highlight: false },
              { label: 'Est. Views',   value: '—', sub: 'this week',   icon: Eye,    highlight: false },
            ].map((stat) => (
              <div key={stat.label} className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl p-5">
                <div className="mb-3">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${stat.highlight ? 'bg-[#BD5B39]/15' : 'bg-[#EDEBE3]'}`}>
                    <stat.icon size={15} className={stat.highlight ? 'text-[#BD5B39]' : 'text-[#8A8778]'} />
                  </div>
                </div>
                <div className={`font-display font-bold text-2xl mb-0.5 ${stat.highlight ? 'text-[#BD5B39]' : 'text-[#2D2A26]'}`}>
                  {stat.value}
                </div>
                <div className="text-xs text-[#8A8778]">{stat.label}</div>
                <div className="text-[10px] text-[#A6A395] mt-0.5">{stat.sub}</div>
              </div>
            ))}
          </div>

          {/* Generate panel — hidden when job is active */}
          {!jobId && (
            <div className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-2xl p-7">
              <h3 className="font-display font-semibold text-[#2D2A26] text-base mb-1">
                Generate a New Video
              </h3>
              <p className="text-[#8A8778] text-sm mb-5">
                Enter a topic and the full AI pipeline runs locally on your machine.
              </p>

              {/* Duration picker */}
              <div className="mb-4">
                <p className="text-[10px] font-medium text-[#A6A395] uppercase tracking-widest mb-2">Video length</p>
                <div className="flex gap-2 items-center flex-wrap">
                  {(['15s', '30s', '60s', '10m', 'custom'] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => setDurationPreset(p)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        durationPreset === p
                          ? 'bg-[#BD5B39]/15 border-[#BD5B39]/50 text-[#BD5B39]'
                          : 'bg-[#FFFFFF] border-[#DEDBCF] text-[#8A8778] hover:border-[#C9C6B8] hover:text-[#A6A395]'
                      }`}
                    >
                      {p === 'custom' ? 'Custom' : p}
                    </button>
                  ))}
                  {durationPreset === 'custom' && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={5}
                        max={CUSTOM_MAX_SECONDS}
                        value={customSeconds}
                        onChange={(e) => setCustomSeconds(Number(e.target.value))}
                        className="w-20 bg-[#FFFFFF] border border-[#DEDBCF] rounded-lg px-2 py-1.5 text-xs text-[#2D2A26] outline-none focus:border-[#BD5B39]/50"
                      />
                      <span className="text-xs text-[#8A8778]">seconds</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Transition picker */}
              <div className="mb-5">
                <p className="text-[10px] font-medium text-[#A6A395] uppercase tracking-widest mb-2">Transition</p>
                <div className="flex gap-2 items-center flex-wrap">
                  {(['cut', 'crossfade', 'slide'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTransitionType(t)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border capitalize transition-colors ${
                        transitionType === t
                          ? 'bg-[#BD5B39]/15 border-[#BD5B39]/50 text-[#BD5B39]'
                          : 'bg-[#FFFFFF] border-[#DEDBCF] text-[#8A8778] hover:border-[#C9C6B8] hover:text-[#A6A395]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                  {transitionType !== 'cut' && (
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={100}
                        max={800}
                        step={50}
                        value={transitionDurationMs}
                        onChange={(e) => setTransitionDurationMs(Number(e.target.value))}
                        className="w-28 accent-[#BD5B39]"
                      />
                      <span className="text-xs text-[#8A8778] font-mono">{transitionDurationMs}ms</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Caption style picker */}
              <div className="mb-5">
                <p className="text-[10px] font-medium text-[#A6A395] uppercase tracking-widest mb-2">Caption style</p>
                <div className="flex gap-2 flex-wrap">
                  {CAPTION_STYLE_OPTIONS.map((o) => (
                    <button
                      key={o.value}
                      onClick={() => setCaptionStyle(o.value)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        captionStyle === o.value
                          ? 'bg-[#BD5B39]/15 border-[#BD5B39]/50 text-[#BD5B39]'
                          : 'bg-[#FFFFFF] border-[#DEDBCF] text-[#8A8778] hover:border-[#C9C6B8] hover:text-[#A6A395]'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Background music toggle */}
              <div className="mb-5">
                <p className="text-[10px] font-medium text-[#A6A395] uppercase tracking-widest mb-2">Background music</p>
                <button
                  type="button"
                  role="switch"
                  aria-checked={musicEnabled}
                  onClick={() => setMusicEnabled((v) => !v)}
                  className="flex items-center gap-2.5"
                >
                  <span
                    className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors ${
                      musicEnabled ? 'bg-[#BD5B39]' : 'bg-[#DEDBCF]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[#F5F4EF] transition-transform ${
                        musicEnabled ? 'translate-x-[18px]' : 'translate-x-1'
                      }`}
                    />
                  </span>
                  <span className={`text-xs font-medium ${musicEnabled ? 'text-[#BD5B39]' : 'text-[#8A8778]'}`}>
                    {musicEnabled ? 'On — a low-volume mood track plays under the narration' : 'Off'}
                  </span>
                </button>
              </div>

              {/* Language picker */}
              <div className="mb-5">
                <p className="text-[10px] font-medium text-[#A6A395] uppercase tracking-widest mb-2">Language</p>
                <div className="flex gap-2 flex-wrap">
                  {(['en','es','fr','de','it','pt','hi'] as const).map((lang) => {
                    const hasClone = clonedLangs.includes(lang);
                    const active = language === lang;
                    return (
                      <button
                        key={lang}
                        onClick={() => setLanguage(lang)}
                        className={`relative px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-[#BD5B39]/15 border-[#BD5B39]/50 text-[#BD5B39]'
                            : 'bg-[#FFFFFF] border-[#DEDBCF] text-[#8A8778] hover:border-[#C9C6B8] hover:text-[#A6A395]'
                        }`}
                      >
                        {lang.toUpperCase()}
                        {hasClone && (
                          <span className="absolute -top-1 -right-1 w-2 h-2 bg-emerald-500 rounded-full border border-[#FFFFFF]" />
                        )}
                      </button>
                    );
                  })}
                </div>
                {clonedLangs.length === 0 && (
                  <p className="text-[10px] text-[#A6A395] mt-2">
                    <Link href="/voice-clone" className="text-[#BD5B39]/70 hover:text-[#BD5B39] transition-colors">Record your voice</Link>
                    {' '}to enable voice cloning — green dot = clone ready
                  </p>
                )}
              </div>

              {/* Voice picker (per-video override; Default = your Settings voice) */}
              <div className="mb-5">
                <p className="text-[10px] font-medium text-[#A6A395] uppercase tracking-widest mb-2">Voice</p>
                <div className="flex gap-2 flex-wrap">
                  {VOICE_OPTIONS.map((v) => (
                    <button
                      key={v.value || 'default'}
                      onClick={() => setVoice(v.value)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        voice === v.value
                          ? 'bg-[#BD5B39]/15 border-[#BD5B39]/50 text-[#BD5B39]'
                          : 'bg-[#FFFFFF] border-[#DEDBCF] text-[#8A8778] hover:border-[#C9C6B8] hover:text-[#A6A395]'
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
                {clonedLangs.includes(language) && (
                  <p className="text-[10px] text-[#A6A395] mt-2">
                    A voice clone exists for {language.toUpperCase()} — it takes priority over these presets.
                  </p>
                )}
              </div>

              {isLongForm && (
                <div className="mb-3 flex items-start gap-2 bg-[#FBEEE6] border border-[#BD5B39]/20 rounded-lg px-3.5 py-2.5">
                  <Sparkles size={13} className="text-[#BD5B39] mt-0.5 flex-shrink-0" />
                  <p className="text-xs text-[#8F7A63]">
                    Long-form videos take significantly longer to generate — the full pipeline (script, voice, B-roll, captions, and rendering) all scale with length. Feel free to leave this page; your video keeps generating in the background and will show up here when it's done.
                  </p>
                </div>
              )}

              <div className="flex gap-3">
                <input
                  className="flex-1 bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl px-4 py-3 text-sm text-[#2D2A26] placeholder-[#A6A395] outline-none focus:border-[#BD5B39]/50 focus:ring-1 focus:ring-[#BD5B39]/20 transition-all"
                  placeholder="e.g. How to master deep work in 30 days..."
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
                />
                <button
                  onClick={handleGenerate}
                  disabled={!topic.trim() || loading}
                  className="flex items-center gap-2 bg-[#BD5B39] text-[#F5F4EF] px-6 py-3 rounded-xl text-sm font-semibold hover:bg-[#D97757] disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex-shrink-0"
                >
                  Generate {durationSeconds}s <ArrowRight size={15} />
                </button>
              </div>

              <div className="mt-4 flex items-center gap-5">
                {['Gemma 4 · Ollama', 'Kokoro TTS', 'Whisper base', 'FFmpeg 8.x'].map((s) => (
                  <span key={s} className="text-[10px] text-[#A6A395] font-mono tracking-wide">{s}</span>
                ))}
              </div>
            </div>
          )}

          {/* Job status panel */}
          {jobId && (
            <div className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-2xl p-7">
              <div className="flex items-center justify-between mb-7">
                <div>
                  <h3 className="font-display font-semibold text-[#2D2A26] text-base mb-0.5">
                    {jobStatus === 'completed'
                      ? 'Video Ready'
                      : jobStatus === 'failed'
                      ? 'Pipeline Failed'
                      : 'Generating…'}
                  </h3>
                  <p className="text-xs font-mono text-[#A6A395]">Job {jobId.slice(0, 8)}…</p>
                </div>
                {jobStatus === 'completed' && <CheckCircle2 size={22} className="text-emerald-500" />}
                {jobStatus === 'failed'    && <XCircle      size={22} className="text-red-500"     />}
                {loading                   && <Loader2      size={20} className="text-[#BD5B39] animate-spin" />}
              </div>

              {/* Pipeline steps */}
              <div className="flex items-start gap-0 mb-6">
                {PIPELINE_STEPS.map((step, i) => {
                  const state = getStepState(step.key, jobStatus);
                  const isLast = i === PIPELINE_STEPS.length - 1;
                  return (
                    <React.Fragment key={step.key}>
                      <div className="flex flex-col items-center gap-1.5 flex-shrink-0">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold transition-all ${
                            state === 'done'
                              ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30'
                              : state === 'active'
                              ? 'bg-[#BD5B39]/20 text-[#BD5B39] ring-1 ring-[#BD5B39]/40 animate-pulse'
                              : state === 'error'
                              ? 'bg-red-500/15 text-red-400'
                              : 'bg-[#EDEBE3] text-[#A6A395]'
                          }`}
                        >
                          {state === 'done' ? <Check size={11} /> : i + 1}
                        </div>
                        <span
                          className={`text-[9px] font-medium uppercase tracking-wide ${
                            state === 'active' ? 'text-[#BD5B39]'
                            : state === 'done'  ? 'text-emerald-400'
                            : state === 'error' ? 'text-red-400'
                            : 'text-[#A6A395]'
                          }`}
                        >
                          {step.label}
                        </span>
                      </div>
                      {!isLast && (
                        <div
                          className={`flex-1 h-px mt-3.5 mx-1 ${
                            getStepState(PIPELINE_STEPS[i + 1].key, jobStatus) !== 'idle'
                              ? 'bg-[#DEDBCF]'
                              : 'bg-[#EDEBE3]'
                          }`}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>

              {/* Error detail */}
              {jobStatus === 'failed' && jobError && (
                <div className="mb-4 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-xl">
                  <p className="text-xs font-mono text-red-400 break-all">{jobError}</p>
                </div>
              )}

              {/* Video player */}
              {videoUrl && (
                <div className="mt-2 border border-[#DEDBCF] rounded-xl overflow-hidden">
                  <video src={videoUrl} controls className="w-full" />
                  <div className="flex items-center gap-4 px-4 py-3 border-t border-[#DEDBCF]">
                    <a
                      href={videoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm text-[#BD5B39] hover:text-[#D97757] transition-colors"
                    >
                      Open in browser →
                    </a>
                  </div>
                </div>
              )}

              {!loading && (
                <button
                  onClick={handleReset}
                  className="mt-5 text-sm text-[#8A8778] hover:text-[#2D2A26] transition-colors"
                >
                  ← Generate another video
                </button>
              )}
            </div>
          )}

          {/* Activity feed */}
          <div>
            <h3 className="font-display font-semibold text-[#2D2A26] text-sm mb-4">Recent Activity</h3>
            <ActivityFeed />
          </div>
        </div>
      </main>
    </div>
  );
}
