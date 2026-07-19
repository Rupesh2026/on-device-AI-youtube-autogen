'use client';

import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import Sidebar from '@/components/dashboard/Sidebar';
import { Copy, Download, Check, FileText, Loader2 } from 'lucide-react';

type ScriptTab = 'hook' | 'narration' | 'seo' | 'scenes' | 'captions';

interface VideoJobScript {
  id: string;
  topic: string;
  created_at: string;
  language: string;
  captions_srt: string | null;
  script_json: {
    hook: string;
    narration: string;
    seo_title: string;
    seo_description: string;
    seo_tags: string[];
    scenes: Array<{
      text: string;
      visual?: { primary_query: string; mood: string; duration_seconds: number };
    }>;
  };
}

const LANG_FLAGS: Record<string, string> = {
  en: '🇺🇸', es: '🇪🇸', fr: '🇫🇷', de: '🇩🇪', it: '🇮🇹', pt: '🇧🇷', hi: '🇮🇳',
};

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      onClick={copy}
      className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-[#FFFFFF] text-[#8A8778] hover:text-[#2D2A26] transition-colors"
    >
      {copied ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function downloadTxt(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ScriptCard({ job }: { job: VideoJobScript }) {
  const [tab, setTab] = useState<ScriptTab>('hook');
  const s = job.script_json;
  const title = s.seo_title || job.topic;
  const date = new Date(job.created_at).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });

  const TABS: { key: ScriptTab; label: string }[] = [
    { key: 'hook', label: 'Hook' },
    { key: 'narration', label: 'Narration' },
    { key: 'seo', label: 'SEO' },
    { key: 'scenes', label: 'Scenes' },
    { key: 'captions', label: 'Captions' },
  ];

  return (
    <div className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl overflow-hidden">
      <div className="px-5 py-4 flex items-start justify-between gap-3 border-b border-[#FFFFFF]">
        <div className="flex-1 min-w-0">
          <h3 className="text-[#2D2A26] font-display font-semibold text-sm truncate">{title}</h3>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-xs text-[#8A8778]">{date}</span>
            <span className="text-xs bg-[#FBEEE6] text-[#BD5B39] px-1.5 py-0.5 rounded font-mono uppercase">
              {LANG_FLAGS[job.language] ?? ''} {job.language}
            </span>
          </div>
        </div>
      </div>

      <div className="px-5 pt-3 pb-0 flex gap-1 flex-wrap">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
              tab === key
                ? 'bg-[#BD5B39] text-[#F5F4EF]'
                : 'bg-[#FFFFFF] text-[#8A8778] hover:text-[#2D2A26]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="px-5 py-4">
        {tab === 'hook' && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-[#8A8778] uppercase tracking-wide">Hook</span>
              <CopyButton text={s.hook} />
            </div>
            <blockquote className="border-l-2 border-[#BD5B39] pl-4 text-[#2D2A26] text-sm leading-relaxed italic">
              {s.hook}
            </blockquote>
          </div>
        )}

        {tab === 'narration' && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-[#8A8778] uppercase tracking-wide">Narration</span>
              <div className="flex gap-2">
                <CopyButton text={s.narration} />
                <button
                  onClick={() => downloadTxt(`${job.id}-narration.txt`, s.narration)}
                  className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-[#FFFFFF] text-[#8A8778] hover:text-[#2D2A26] transition-colors"
                >
                  <Download size={12} /> .txt
                </button>
              </div>
            </div>
            <pre className="font-mono text-xs text-[#2D2A26] bg-[#F5F4EF] rounded-lg p-4 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
              {s.narration}
            </pre>
          </div>
        )}

        {tab === 'seo' && (
          <div className="space-y-4">
            <div>
              <span className="text-xs text-[#8A8778] uppercase tracking-wide block mb-1">Title</span>
              <div className="flex items-center gap-2">
                <p className="text-[#2D2A26] text-sm flex-1">{s.seo_title}</p>
                <CopyButton text={s.seo_title} />
              </div>
            </div>
            <div>
              <span className="text-xs text-[#8A8778] uppercase tracking-wide block mb-1">Description</span>
              <div className="flex items-start gap-2">
                <p className="text-[#2D2A26] text-sm flex-1 leading-relaxed">{s.seo_description}</p>
                <CopyButton text={s.seo_description} />
              </div>
            </div>
            <div>
              <span className="text-xs text-[#8A8778] uppercase tracking-wide block mb-2">Tags</span>
              <div className="flex flex-wrap gap-1.5">
                {(s.seo_tags ?? []).map((tag) => (
                  <span key={tag} className="px-2 py-0.5 bg-[#FBEEE6] text-[#BD5B39] text-xs rounded-full">
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'scenes' && (
          <div className="space-y-3">
            {(s.scenes ?? []).map((scene, i) => (
              <div key={i} className="flex gap-3 text-sm">
                <span className="w-5 h-5 rounded-full bg-[#FFFFFF] text-[#8A8778] text-xs flex items-center justify-center flex-shrink-0 mt-0.5">
                  {i + 1}
                </span>
                <div className="flex-1">
                  <p className="text-[#2D2A26] leading-relaxed">{scene.text}</p>
                  {scene.visual && (
                    <div className="mt-1 flex items-center gap-3 text-xs text-[#8A8778]">
                      <span>🔍 {scene.visual.primary_query}</span>
                      <span>· {scene.visual.mood}</span>
                      <span>· {scene.visual.duration_seconds}s</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'captions' && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-[#8A8778] uppercase tracking-wide">Captions (SRT)</span>
              {job.captions_srt && <CopyButton text={job.captions_srt} />}
            </div>
            {job.captions_srt ? (
              <pre className="font-mono text-xs text-[#2D2A26] bg-[#F5F4EF] rounded-lg p-4 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
                {job.captions_srt}
              </pre>
            ) : (
              <p className="text-[#8A8778] text-sm">Captions not available for this video.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ScriptsPage() {
  const [jobs, setJobs] = useState<VideoJobScript[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [langFilter, setLangFilter] = useState('all');

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('video_jobs')
        .select('id, topic, created_at, language, script_json, captions_srt')
        .eq('status', 'completed')
        .not('script_json', 'is', null)
        .order('created_at', { ascending: false });
      setJobs((data as VideoJobScript[]) ?? []);
      setLoading(false);
    })();
  }, []);

  const langs = ['all', ...Array.from(new Set(jobs.map((j) => j.language)))];

  const filtered = jobs.filter((j) => {
    const title = j.script_json?.seo_title ?? j.topic;
    const matchSearch = title.toLowerCase().includes(search.toLowerCase());
    const matchLang = langFilter === 'all' || j.language === langFilter;
    return matchSearch && matchLang;
  });

  return (
    <div className="flex h-screen bg-[#F5F4EF] overflow-hidden">
      <Sidebar />
      <main className="flex-1 ml-56 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-8 py-8">
          <div className="mb-8">
            <h1 className="font-display text-2xl font-bold text-[#2D2A26]">Scripts</h1>
            <p className="text-[#8A8778] text-sm mt-1">Browse and export your generated video scripts.</p>
          </div>

          <div className="flex gap-3 mb-6">
            <input
              type="text"
              placeholder="Search scripts..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 bg-[#FFFFFF] border border-[#DEDBCF] text-[#2D2A26] rounded-lg px-4 py-2 text-sm placeholder-[#A6A395] focus:outline-none focus:border-[#BD5B39]/50"
            />
            <select
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
              className="bg-[#FFFFFF] border border-[#DEDBCF] text-[#2D2A26] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#BD5B39]/50"
            >
              {langs.map((l) => (
                <option key={l} value={l}>
                  {l === 'all' ? 'All Languages' : l.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 size={24} className="animate-spin text-[#8A8778]" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <FileText size={40} className="text-[#DEDBCF] mb-4" />
              <p className="text-[#8A8778] text-sm">
                {jobs.length === 0
                  ? 'No scripts yet. Generate your first video from the Dashboard.'
                  : 'No scripts match your filter.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map((job) => (
                <ScriptCard key={job.id} job={job} />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
