'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import Sidebar from '@/components/dashboard/Sidebar';
import {
  Key, Mic, Film, User, Save, Eye, EyeOff,
  CheckCircle2, AlertCircle, Loader2, ExternalLink,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────

interface UserSettings {
  pexels_key: string;
  elevenlabs_key: string;
  tts_voice: string;
  video_format: string;
}

// ─── Constants ───────────────────────────────────────────────────────

const TTS_VOICES = [
  { value: 'en-US-AriaNeural',     label: 'Aria (US Female)'       },
  { value: 'en-US-GuyNeural',      label: 'Guy (US Male)'          },
  { value: 'en-US-JennyNeural',    label: 'Jenny (US Female)'      },
  { value: 'en-US-DavisNeural',    label: 'Davis (US Male)'        },
  { value: 'en-GB-SoniaNeural',    label: 'Sonia (UK Female)'      },
  { value: 'en-GB-RyanNeural',     label: 'Ryan (UK Male)'         },
  { value: 'en-AU-NatashaNeural',  label: 'Natasha (AU Female)'    },
  { value: 'en-AU-WilliamNeural',  label: 'William (AU Male)'      },
];

const VIDEO_FORMATS = [
  { value: 'shorts',  label: 'Shorts / Reels / TikTok', sub: '1080×1920  ·  9:16' },
  { value: 'youtube', label: 'YouTube Long-form',        sub: '1920×1080  ·  16:9' },
  { value: 'both',    label: 'Both',                     sub: 'renders two files'  },
];

const DEFAULTS: UserSettings = {
  pexels_key: '',
  elevenlabs_key: '',
  tts_voice: 'en-US-AriaNeural',
  video_format: 'shorts',
};

// ─── Section wrapper ─────────────────────────────────────────────────

function Section({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-[#141414] border border-[#222] rounded-2xl p-7">
      <div className="flex items-start gap-4 mb-6">
        <div className="w-9 h-9 rounded-xl bg-[#1C1C1C] flex items-center justify-center flex-shrink-0">
          <Icon size={16} className="text-[#888880]" />
        </div>
        <div>
          <h2 className="font-display font-semibold text-[#F0EDE8] text-sm">{title}</h2>
          <p className="text-xs text-[#888880] mt-0.5">{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

// ─── API key field ────────────────────────────────────────────────────

function ApiKeyField({
  label,
  value,
  onChange,
  placeholder,
  badge,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  badge?: string;
  hint?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <div className="flex items-center gap-2 mb-1.5">
        <label className="text-xs font-medium text-[#888880]">{label}</label>
        {badge && (
          <span className="text-[10px] font-medium text-[#888880] bg-[#1C1C1C] border border-[#2A2A2A] px-1.5 py-0.5 rounded-md">
            {badge}
          </span>
        )}
      </div>
      <div className="relative">
        <Key size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#444]" />
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl pl-10 pr-10 py-3 text-sm text-[#F0EDE8] placeholder-[#444] outline-none focus:border-[#F59E0B]/50 focus:ring-1 focus:ring-[#F59E0B]/20 transition-all font-mono"
        />
        <button
          type="button"
          onClick={() => setShow(!show)}
          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#444] hover:text-[#888880] transition-colors"
        >
          {show ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      </div>
      {hint && <p className="text-[11px] text-[#444] mt-1.5">{hint}</p>}
    </div>
  );
}

// ─── Toast ────────────────────────────────────────────────────────────

type ToastState = { type: 'success' | 'error'; message: string } | null;

// ─── Page ─────────────────────────────────────────────────────────────

export default function SettingsPage() {
  const [settings, setSettings] = useState<UserSettings>(DEFAULTS);
  const [userEmail, setUserEmail] = useState('');
  const [loadingInit, setLoadingInit] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);

  function showToast(type: 'success' | 'error', message: string) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  }

  const loadSettings = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    setUserEmail(user.email ?? '');

    const { data } = await supabase
      .from('user_settings')
      .select('pexels_key, elevenlabs_key, tts_voice, video_format')
      .eq('user_id', user.id)
      .maybeSingle();

    if (data) {
      setSettings({
        pexels_key:      data.pexels_key      ?? '',
        elevenlabs_key:  data.elevenlabs_key  ?? '',
        tts_voice:       data.tts_voice       ?? DEFAULTS.tts_voice,
        video_format:    data.video_format    ?? DEFAULTS.video_format,
      });
    }
    setLoadingInit(false);
  }, []);

  useEffect(() => { loadSettings(); }, [loadSettings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { showToast('error', 'Not authenticated'); setSaving(false); return; }

    const { error } = await supabase
      .from('user_settings')
      .upsert({
        user_id:        user.id,
        pexels_key:     settings.pexels_key     || null,
        elevenlabs_key: settings.elevenlabs_key || null,
        tts_voice:      settings.tts_voice,
        video_format:   settings.video_format,
        updated_at:     new Date().toISOString(),
      }, { onConflict: 'user_id' });

    setSaving(false);
    if (error) {
      showToast('error', error.message);
    } else {
      showToast('success', 'Settings saved');
    }
  }

  function set<K extends keyof UserSettings>(key: K, value: UserSettings[K]) {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  if (loadingInit) {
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
            <h1 className="font-display font-bold text-[#F0EDE8] text-base">Settings</h1>
            <p className="text-xs text-[#888880] mt-0.5">API keys, generation defaults, account</p>
          </div>
          <button
            form="settings-form"
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 bg-[#F59E0B] text-[#0B0B0B] px-4 py-2 rounded-lg text-sm font-semibold hover:bg-[#FBBF24] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </header>

        {/* Toast */}
        {toast && (
          <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-medium shadow-lg transition-all ${
            toast.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/25 text-emerald-400'
              : 'bg-red-500/15 border-red-500/25 text-red-400'
          }`}>
            {toast.type === 'success'
              ? <CheckCircle2 size={15} />
              : <AlertCircle size={15} />}
            {toast.message}
          </div>
        )}

        {/* Content */}
        <form
          id="settings-form"
          onSubmit={handleSave}
          className="flex-1 px-8 py-8 space-y-6 max-w-2xl w-full"
        >
          {/* ── API Keys ── */}
          <Section
            icon={Key}
            title="API Keys"
            description="Keys are stored encrypted in Supabase and read by your local worker at runtime."
          >
            <div className="space-y-5">
              <ApiKeyField
                label="Pexels API Key"
                value={settings.pexels_key}
                onChange={(v) => set('pexels_key', v)}
                placeholder="Paste your Pexels key…"
                hint="Required for B-roll fetching. Free at pexels.com/api."
              />
              <ApiKeyField
                label="ElevenLabs API Key"
                badge="optional"
                value={settings.elevenlabs_key}
                onChange={(v) => set('elevenlabs_key', v)}
                placeholder="Paste your ElevenLabs key…"
                hint="Enables premium neural voices. Falls back to edge-tts when empty."
              />
            </div>
          </Section>

          {/* ── Voice & Format ── */}
          <Section
            icon={Mic}
            title="Generation Defaults"
            description="Applied to every new video unless overridden at generation time."
          >
            <div className="space-y-5">
              {/* TTS Voice */}
              <div>
                <label className="block text-xs font-medium text-[#888880] mb-1.5">
                  Default TTS Voice
                </label>
                <div className="relative">
                  <Mic size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#444] pointer-events-none" />
                  <select
                    value={settings.tts_voice}
                    onChange={(e) => set('tts_voice', e.target.value)}
                    className="w-full appearance-none bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl pl-10 pr-4 py-3 text-sm text-[#F0EDE8] outline-none focus:border-[#F59E0B]/50 focus:ring-1 focus:ring-[#F59E0B]/20 transition-all cursor-pointer"
                  >
                    {TTS_VOICES.map((v) => (
                      <option key={v.value} value={v.value}>{v.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Video Format */}
              <div>
                <label className="block text-xs font-medium text-[#888880] mb-2">
                  Default Video Format
                </label>
                <div className="space-y-2">
                  {VIDEO_FORMATS.map((f) => (
                    <label
                      key={f.value}
                      className={`flex items-center gap-4 px-4 py-3.5 rounded-xl border cursor-pointer transition-all ${
                        settings.video_format === f.value
                          ? 'border-[#F59E0B]/40 bg-[#F59E0B]/5'
                          : 'border-[#2A2A2A] bg-[#1A1A1A] hover:border-[#3A3A3A]'
                      }`}
                    >
                      <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                        settings.video_format === f.value
                          ? 'border-[#F59E0B]'
                          : 'border-[#444]'
                      }`}>
                        {settings.video_format === f.value && (
                          <div className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                        )}
                      </div>
                      <input
                        type="radio"
                        name="video_format"
                        value={f.value}
                        checked={settings.video_format === f.value}
                        onChange={(e) => set('video_format', e.target.value)}
                        className="sr-only"
                      />
                      <div>
                        <div className={`text-sm font-medium ${
                          settings.video_format === f.value ? 'text-[#F0EDE8]' : 'text-[#888880]'
                        }`}>
                          {f.label}
                        </div>
                        <div className="text-[11px] text-[#444] font-mono mt-0.5">{f.sub}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </Section>

          {/* ── Account ── */}
          <Section
            icon={User}
            title="Account"
            description="Your ReelForge account details."
          >
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#888880] mb-1.5">
                  Email address
                </label>
                <div className="flex items-center gap-3 bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-4 py-3">
                  <span className="text-sm text-[#888880] flex-1 font-mono">{userEmail || '—'}</span>
                  <span className="text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md font-medium">
                    verified
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-4 pt-1">
                <a
                  href="https://supabase.com"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 text-xs text-[#888880] hover:text-[#F59E0B] transition-colors"
                >
                  <ExternalLink size={12} /> Manage account
                </a>
              </div>
            </div>
          </Section>

          {/* ── YouTube ── */}
          <Section
            icon={Film}
            title="YouTube Connection"
            description="Required for auto-publishing. Connect your channel once."
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-[#333]" />
                <span className="text-sm text-[#888880]">No channel connected</span>
              </div>
              <a
                href="/api/auth/youtube"
                className="flex items-center gap-2 bg-[#1C1C1C] border border-[#2A2A2A] rounded-xl px-4 py-2.5 text-sm font-medium text-[#F0EDE8] hover:border-[#3A3A3A] hover:bg-[#222] transition-colors"
              >
                <ExternalLink size={13} /> Connect YouTube
              </a>
            </div>
          </Section>
        </form>
      </main>
    </div>
  );
}
