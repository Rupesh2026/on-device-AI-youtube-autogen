'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import {
  ArrowRight, ArrowLeft, Key, Eye, EyeOff,
  CheckCircle2, Loader2, ExternalLink,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────

interface WizardData {
  channelName: string;
  topic: string;
  audience: string;
  tone: string;
  schedule: string;
  pexelsKey: string;
}

// ─── Step config ─────────────────────────────────────────────────────

const STEPS = [
  { number: 1, label: 'Channel'  },
  { number: 2, label: 'Style'    },
  { number: 3, label: 'Schedule' },
  { number: 4, label: 'YouTube'  },
  { number: 5, label: 'API Key'  },
];

// ─── Option data ──────────────────────────────────────────────────────

const AUDIENCES = [
  { value: 'general',   label: 'General',       sub: 'Broad appeal'        },
  { value: 'tech',      label: 'Tech & Science', sub: 'Gadgets, AI, coding' },
  { value: 'business',  label: 'Business',       sub: 'Entrepreneurship'    },
  { value: 'lifestyle', label: 'Lifestyle',      sub: 'Health, mindset'     },
  { value: 'fitness',   label: 'Fitness',        sub: 'Workouts, nutrition' },
  { value: 'finance',   label: 'Finance',        sub: 'Investing, money'    },
];

const TONES = [
  { value: 'casual',        label: 'Casual',        sub: 'Conversational, relaxed'    },
  { value: 'educational',   label: 'Educational',   sub: 'Informative, clear'         },
  { value: 'motivational',  label: 'Motivational',  sub: 'Energetic, inspiring'       },
  { value: 'professional',  label: 'Professional',  sub: 'Polished, authoritative'    },
];

const SCHEDULES = [
  { value: 'daily',   label: 'Daily',        sub: '7 videos / week',  badge: 'Max growth'   },
  { value: '3x_week', label: '3× per week',  sub: '3 videos / week',  badge: 'Recommended'  },
  { value: 'weekly',  label: 'Weekly',       sub: '1 video / week',   badge: 'Easy pace'    },
];

// ─── Small components ─────────────────────────────────────────────────

function OptionTile({
  selected,
  onClick,
  label,
  sub,
}: {
  selected: boolean;
  onClick: () => void;
  label: string;
  sub?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left px-4 py-3.5 rounded-xl border transition-all ${
        selected
          ? 'border-[#BD5B39]/50 bg-[#BD5B39]/8 text-[#2D2A26]'
          : 'border-[#DEDBCF] bg-[#FFFFFF] text-[#8A8778] hover:border-[#C9C6B8] hover:text-[#2D2A26]'
      }`}
    >
      <div className="flex items-center gap-3">
        <div className={`w-3.5 h-3.5 rounded-full border-2 flex-shrink-0 flex items-center justify-center ${
          selected ? 'border-[#BD5B39]' : 'border-[#A6A395]'
        }`}>
          {selected && <div className="w-1.5 h-1.5 rounded-full bg-[#BD5B39]" />}
        </div>
        <div>
          <div className={`text-sm font-medium ${selected ? 'text-[#2D2A26]' : ''}`}>{label}</div>
          {sub && <div className="text-[11px] text-[#A6A395] mt-0.5">{sub}</div>}
        </div>
      </div>
    </button>
  );
}

// ─── Step views ───────────────────────────────────────────────────────

function Step1({ data, onChange }: { data: WizardData; onChange: (k: keyof WizardData, v: string) => void }) {
  return (
    <div className="space-y-5">
      <div>
        <label className="block text-xs font-medium text-[#8A8778] mb-1.5">Channel name</label>
        <input
          type="text"
          required
          value={data.channelName}
          onChange={(e) => onChange('channelName', e.target.value)}
          placeholder="e.g. ProductivityUnlocked"
          className="w-full bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl px-4 py-3 text-sm text-[#2D2A26] placeholder-[#A6A395] outline-none focus:border-[#BD5B39]/50 focus:ring-1 focus:ring-[#BD5B39]/20 transition-all"
        />
        <p className="text-[11px] text-[#A6A395] mt-1.5">This will appear on your roadmap and scripts.</p>
      </div>

      <div>
        <label className="block text-xs font-medium text-[#8A8778] mb-1.5">Content niche / topic</label>
        <input
          type="text"
          required
          value={data.topic}
          onChange={(e) => onChange('topic', e.target.value)}
          placeholder="e.g. AI productivity, stoicism, minimalist living…"
          className="w-full bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl px-4 py-3 text-sm text-[#2D2A26] placeholder-[#A6A395] outline-none focus:border-[#BD5B39]/50 focus:ring-1 focus:ring-[#BD5B39]/20 transition-all"
        />
        <p className="text-[11px] text-[#A6A395] mt-1.5">The AI uses this to generate your 30-day roadmap and video scripts.</p>
      </div>
    </div>
  );
}

function Step2({ data, onChange }: { data: WizardData; onChange: (k: keyof WizardData, v: string) => void }) {
  return (
    <div className="space-y-6">
      <div>
        <label className="block text-xs font-medium text-[#8A8778] mb-2">Target audience</label>
        <div className="grid grid-cols-2 gap-2">
          {AUDIENCES.map((a) => (
            <OptionTile
              key={a.value}
              selected={data.audience === a.value}
              onClick={() => onChange('audience', a.value)}
              label={a.label}
              sub={a.sub}
            />
          ))}
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-[#8A8778] mb-2">Video tone</label>
        <div className="grid grid-cols-2 gap-2">
          {TONES.map((t) => (
            <OptionTile
              key={t.value}
              selected={data.tone === t.value}
              onClick={() => onChange('tone', t.value)}
              label={t.label}
              sub={t.sub}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function Step3({ data, onChange }: { data: WizardData; onChange: (k: keyof WizardData, v: string) => void }) {
  return (
    <div className="space-y-2">
      {SCHEDULES.map((s) => (
        <button
          key={s.value}
          type="button"
          onClick={() => onChange('schedule', s.value)}
          className={`w-full flex items-center justify-between px-5 py-4 rounded-xl border transition-all ${
            data.schedule === s.value
              ? 'border-[#BD5B39]/50 bg-[#BD5B39]/8'
              : 'border-[#DEDBCF] bg-[#FFFFFF] hover:border-[#C9C6B8]'
          }`}
        >
          <div className="flex items-center gap-4">
            <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 flex items-center justify-center ${
              data.schedule === s.value ? 'border-[#BD5B39]' : 'border-[#A6A395]'
            }`}>
              {data.schedule === s.value && <div className="w-2 h-2 rounded-full bg-[#BD5B39]" />}
            </div>
            <div className="text-left">
              <div className={`text-sm font-medium ${data.schedule === s.value ? 'text-[#2D2A26]' : 'text-[#8A8778]'}`}>
                {s.label}
              </div>
              <div className="text-[11px] text-[#A6A395] font-mono mt-0.5">{s.sub}</div>
            </div>
          </div>
          <span className={`text-[10px] font-medium px-2 py-1 rounded-md border ${
            data.schedule === s.value
              ? 'text-[#BD5B39] bg-[#BD5B39]/10 border-[#BD5B39]/25'
              : 'text-[#A6A395] bg-[#EDEBE3] border-[#DEDBCF]'
          }`}>
            {s.badge}
          </span>
        </button>
      ))}
    </div>
  );
}

function Step4() {
  return (
    <div className="space-y-5">
      <div className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl p-5 text-center space-y-4">
        <div className="w-12 h-12 bg-red-500/10 rounded-2xl flex items-center justify-center mx-auto">
          {/* YouTube icon */}
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path d="M22.54 6.42a2.78 2.78 0 0 0-1.95-1.96C18.88 4 12 4 12 4s-6.88 0-8.59.46A2.78 2.78 0 0 0 1.46 6.42 29 29 0 0 0 1 12a29 29 0 0 0 .46 5.58 2.78 2.78 0 0 0 1.95 1.95C5.12 20 12 20 12 20s6.88 0 8.59-.47a2.78 2.78 0 0 0 1.95-1.95A29 29 0 0 0 23 12a29 29 0 0 0-.46-5.58Z" fill="#FF0000"/>
            <path d="m9.75 15.02 5.75-3.02-5.75-3.02v6.04Z" fill="white"/>
          </svg>
        </div>
        <div>
          <p className="text-sm font-medium text-[#2D2A26]">Connect your YouTube channel</p>
          <p className="text-xs text-[#8A8778] mt-1">Required for auto-publishing videos. You can also connect later in Settings.</p>
        </div>
        <a
          href="/api/auth/youtube"
          className="inline-flex items-center gap-2 bg-red-600 hover:bg-red-500 text-white px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors"
        >
          <ExternalLink size={14} /> Connect YouTube
        </a>
      </div>

      <p className="text-center text-xs text-[#A6A395]">
        Skip for now — you can connect anytime from{' '}
        <Link href="/settings" className="text-[#BD5B39] hover:text-[#D97757] transition-colors">
          Settings
        </Link>
        .
      </p>
    </div>
  );
}

function Step5({ data, onChange }: { data: WizardData; onChange: (k: keyof WizardData, v: string) => void }) {
  const [show, setShow] = useState(false);

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-medium text-[#8A8778]">Pexels API key</label>
          <a
            href="https://www.pexels.com/api/"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-[10px] text-[#BD5B39] hover:text-[#D97757] transition-colors"
          >
            Get free key <ExternalLink size={10} />
          </a>
        </div>
        <div className="relative">
          <Key size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A6A395]" />
          <input
            type={show ? 'text' : 'password'}
            value={data.pexelsKey}
            onChange={(e) => onChange('pexelsKey', e.target.value)}
            placeholder="Paste your Pexels API key…"
            autoComplete="off"
            className="w-full bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl pl-10 pr-10 py-3 text-sm text-[#2D2A26] placeholder-[#A6A395] outline-none focus:border-[#BD5B39]/50 focus:ring-1 focus:ring-[#BD5B39]/20 transition-all font-mono"
          />
          <button
            type="button"
            onClick={() => setShow(!show)}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#A6A395] hover:text-[#8A8778] transition-colors"
          >
            {show ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
        <p className="text-[11px] text-[#A6A395] mt-1.5">
          Used to fetch B-roll footage for your videos. Free plan allows 200 req/hour — more than enough.
        </p>
      </div>

      <div className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl p-4 space-y-2">
        <p className="text-xs font-medium text-[#8A8778]">What happens next</p>
        {[
          'Your 30-day content roadmap is generated',
          'Each day gets a unique hook and video angle',
          'Click any day to generate the full video',
        ].map((item) => (
          <div key={item} className="flex items-start gap-2.5">
            <CheckCircle2 size={13} className="text-emerald-500 flex-shrink-0 mt-0.5" />
            <span className="text-xs text-[#8A8778]">{item}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Progress bar ─────────────────────────────────────────────────────

function ProgressBar({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-0 mb-10">
      {STEPS.map((step, i) => {
        const done = step.number < current;
        const active = step.number === current;
        const isLast = i === STEPS.length - 1;
        return (
          <React.Fragment key={step.number}>
            <div className="flex flex-col items-center gap-1.5">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold transition-all ${
                done   ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30'
                : active ? 'bg-[#BD5B39] text-[#F5F4EF]'
                : 'bg-[#EDEBE3] text-[#A6A395]'
              }`}>
                {done ? <CheckCircle2 size={13} /> : step.number}
              </div>
              <span className={`text-[9px] font-medium uppercase tracking-wide ${
                active ? 'text-[#BD5B39]'
                : done   ? 'text-emerald-400'
                : 'text-[#DEDBCF]'
              }`}>
                {step.label}
              </span>
            </div>
            {!isLast && (
              <div className={`flex-1 h-px mb-4 mx-1 transition-all ${
                done ? 'bg-emerald-500/30' : 'bg-[#EDEBE3]'
              }`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ─── Step meta ────────────────────────────────────────────────────────

const STEP_COPY = [
  { title: 'Set up your channel',      sub: "Tell us what you're building."                          },
  { title: 'Define your style',        sub: 'The AI adapts scripts to your audience and voice.'      },
  { title: 'Choose your pace',         sub: 'We generate one video per scheduled slot.'              },
  { title: 'Connect YouTube',          sub: 'Publish directly from the dashboard.'                   },
  { title: 'Add your Pexels key',      sub: 'Fetches free stock footage for every scene.'            },
];

// ─── Wizard ───────────────────────────────────────────────────────────

export default function OnboardingPage() {
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<WizardData>({
    channelName: '',
    topic:       '',
    audience:    'general',
    tone:        'educational',
    schedule:    '3x_week',
    pexelsKey:   '',
  });

  function set(key: keyof WizardData, value: string) {
    setData((prev) => ({ ...prev, [key]: value }));
  }

  function canAdvance(): boolean {
    if (step === 1) return !!data.channelName.trim() && !!data.topic.trim();
    return true; // steps 2-5 always have a valid default
  }

  function handleBack() {
    if (step > 1) setStep((s) => s - 1);
  }

  async function handleNext() {
    if (!canAdvance()) return;
    if (step < 5) { setStep((s) => s + 1); return; }
    await handleComplete();
  }

  async function handleComplete() {
    setSaving(true);
    setError(null);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      // 1. Upsert profile
      const { error: profileErr } = await supabase
        .from('profiles')
        .upsert({
          id:                user.id,
          channel_name:      data.channelName,
          username:          data.channelName,
          topic:             data.topic,
          audience:          data.audience,
          tone:              data.tone,
          posting_schedule:  data.schedule,
          onboarding_completed: true,
        }, { onConflict: 'id' });

      if (profileErr) throw profileErr;

      // 2. Upsert user_settings (Pexels key)
      if (data.pexelsKey.trim()) {
        const { error: settingsErr } = await supabase
          .from('user_settings')
          .upsert({
            user_id:    user.id,
            pexels_key: data.pexelsKey.trim(),
            updated_at: new Date().toISOString(),
          }, { onConflict: 'user_id' });

        if (settingsErr) throw settingsErr;
      }

      // 3. Kick off roadmap generation (fire-and-forget — dashboard shows pending)
      fetch('/api/roadmap', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ userId: user.id, topic: data.topic }),
      }).catch(() => {}); // non-blocking

      window.location.href = '/dashboard';
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      setSaving(false);
    }
  }

  const copy = STEP_COPY[step - 1];

  return (
    <div className="min-h-screen bg-[#F5F4EF] flex flex-col items-center justify-center px-4 py-12">
      {/* Logo */}
      <Link href="/" className="flex items-center gap-3 mb-10">
        <div className="w-9 h-9 bg-[#BD5B39] rounded-xl flex items-center justify-center font-display font-bold text-[#F5F4EF] text-sm tracking-tight">
          RF
        </div>
        <span className="font-display font-bold text-[#2D2A26] text-lg tracking-tight">ReelForge</span>
      </Link>

      {/* Card */}
      <div className="w-full max-w-lg bg-[#FFFFFF] border border-[#DEDBCF] rounded-2xl p-8">
        <ProgressBar current={step} />

        {/* Step header */}
        <div className="mb-7">
          <h1 className="font-display font-bold text-2xl text-[#2D2A26] tracking-tight mb-1">
            {copy.title}
          </h1>
          <p className="text-sm text-[#8A8778]">{copy.sub}</p>
        </div>

        {/* Error */}
        {error && (
          <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 mb-5">
            <span className="text-sm text-red-400">{error}</span>
          </div>
        )}

        {/* Step content */}
        <div className="mb-8">
          {step === 1 && <Step1 data={data} onChange={set} />}
          {step === 2 && <Step2 data={data} onChange={set} />}
          {step === 3 && <Step3 data={data} onChange={set} />}
          {step === 4 && <Step4 />}
          {step === 5 && <Step5 data={data} onChange={set} />}
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={handleBack}
            disabled={step === 1}
            className="flex items-center gap-2 text-sm text-[#8A8778] hover:text-[#2D2A26] disabled:opacity-0 disabled:pointer-events-none transition-colors"
          >
            <ArrowLeft size={14} /> Back
          </button>

          <button
            type="button"
            onClick={handleNext}
            disabled={!canAdvance() || saving}
            className="flex items-center gap-2 bg-[#BD5B39] text-[#F5F4EF] px-6 py-2.5 rounded-xl text-sm font-semibold hover:bg-[#D97757] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {saving ? (
              <><Loader2 size={14} className="animate-spin" /> Setting up…</>
            ) : step === 5 ? (
              <>Complete Setup <CheckCircle2 size={14} /></>
            ) : (
              <>Continue <ArrowRight size={14} /></>
            )}
          </button>
        </div>

        {/* Step counter */}
        <p className="text-center text-[11px] text-[#DEDBCF] mt-6">
          Step {step} of {STEPS.length}
        </p>
      </div>
    </div>
  );
}
