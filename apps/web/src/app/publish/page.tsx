'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import Sidebar from '@/components/dashboard/Sidebar';
import { Upload, CheckCircle2, AlertCircle, Loader2, ExternalLink } from 'lucide-react';

const LANG_FLAGS: Record<string, string> = {
  en: '🇺🇸', es: '🇪🇸', fr: '🇫🇷', de: '🇩🇪', it: '🇮🇹', pt: '🇧🇷', hi: '🇮🇳',
};

interface VideoJob {
  id: string;
  topic: string;
  duration_minutes: number;
  language: string;
  script_json: { seo_title?: string } | null;
  youtube_url: string | null;
  status: string;
}

interface YouTubeAccount {
  channel_name: string;
}

export default function PublishPage() {
  const [jobs, setJobs] = useState<VideoJob[]>([]);
  const [ytAccount, setYtAccount] = useState<YouTubeAccount | null>(null);
  const [publishing, setPublishing] = useState<Record<string, boolean>>({});
  const [queued, setQueued] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const [{ data: jobsData }, { data: ytData }] = await Promise.all([
        supabase
          .from('video_jobs')
          .select('id, topic, duration_minutes, language, script_json, youtube_url, status')
          .eq('status', 'completed')
          .order('created_at', { ascending: false }),
        supabase
          .from('youtube_accounts')
          .select('channel_name')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

      setJobs((jobsData as VideoJob[]) ?? []);
      setYtAccount(ytData as YouTubeAccount | null);
      setLoading(false);
    })();
  }, []);

  async function handlePublish(jobId: string) {
    setPublishing((p) => ({ ...p, [jobId]: true }));
    try {
      const res = await fetch('/api/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId }),
      });
      if (res.ok) {
        setQueued((q) => ({ ...q, [jobId]: true }));
        pollUntilPublished(jobId);
      } else {
        const { error } = await res.json();
        alert(error ?? 'Failed to queue publish');
      }
    } finally {
      setPublishing((p) => ({ ...p, [jobId]: false }));
    }
  }

  function pollUntilPublished(jobId: string, attempt = 0) {
    if (attempt >= 30) { // ~2.5 min ceiling — YouTube upload can be slow
      setQueued((q) => ({ ...q, [jobId]: false }));
      return;
    }
    setTimeout(async () => {
      const { data } = await supabase
        .from('video_jobs')
        .select('youtube_url')
        .eq('id', jobId)
        .maybeSingle();
      if (data?.youtube_url?.includes('youtube.com')) {
        setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, youtube_url: data.youtube_url } : j)));
        setQueued((q) => ({ ...q, [jobId]: false }));
      } else {
        pollUntilPublished(jobId, attempt + 1);
      }
    }, 5000);
  }

  return (
    <div className="flex h-screen bg-[#F5F4EF] overflow-hidden">
      <Sidebar />
      <main className="flex-1 ml-56 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-8 py-8">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-bold text-[#2D2A26]">Publish</h1>
            <p className="text-[#8A8778] text-sm mt-1">Upload your completed videos to YouTube.</p>
          </div>

          {!loading && (
            <div
              className={`flex items-center gap-3 px-4 py-3 rounded-xl mb-6 border ${
                ytAccount
                  ? 'bg-green-500/10 border-green-500/20'
                  : 'bg-amber-500/10 border-amber-500/20'
              }`}
            >
              {ytAccount ? (
                <>
                  <CheckCircle2 size={16} className="text-green-400 flex-shrink-0" />
                  <span className="text-green-300 text-sm">
                    Connected as <span className="font-medium">@{ytAccount.channel_name}</span>
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle size={16} className="text-amber-400 flex-shrink-0" />
                  <span className="text-amber-300 text-sm">
                    No YouTube account connected.{' '}
                    <Link href="/settings" className="underline hover:text-amber-200">
                      Go to Settings → YouTube
                    </Link>
                  </span>
                </>
              )}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 size={24} className="animate-spin text-[#8A8778]" />
            </div>
          ) : jobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <Upload size={40} className="text-[#DEDBCF] mb-4" />
              <p className="text-[#8A8778] text-sm">
                No completed videos yet. Generate one from the Dashboard.
              </p>
            </div>
          ) : (
            <div className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#FFFFFF]">
                    <th className="text-left px-5 py-3 text-xs text-[#8A8778] font-medium uppercase tracking-wide">Title</th>
                    <th className="text-left px-4 py-3 text-xs text-[#8A8778] font-medium uppercase tracking-wide">Duration</th>
                    <th className="text-left px-4 py-3 text-xs text-[#8A8778] font-medium uppercase tracking-wide">Language</th>
                    <th className="text-left px-4 py-3 text-xs text-[#8A8778] font-medium uppercase tracking-wide">Status</th>
                    <th className="text-right px-5 py-3 text-xs text-[#8A8778] font-medium uppercase tracking-wide">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((job) => {
                    const title = job.script_json?.seo_title ?? job.topic;
                    const isYtPublished = !!job.youtube_url?.includes('youtube.com');
                    const isQueued = queued[job.id];
                    const isLoading = publishing[job.id];

                    return (
                      <tr key={job.id} className="border-b border-[#FFFFFF] last:border-0 hover:bg-[#FFFFFF]/50">
                        <td className="px-5 py-3 text-[#2D2A26] max-w-xs truncate">{title}</td>
                        <td className="px-4 py-3 text-[#8A8778]">{job.duration_minutes}m</td>
                        <td className="px-4 py-3">
                          <span className="text-xs bg-[#FBEEE6] text-[#BD5B39] px-2 py-0.5 rounded font-mono">
                            {LANG_FLAGS[job.language] ?? ''} {job.language?.toUpperCase()}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {isQueued ? (
                            <span className="flex items-center gap-1 text-xs text-amber-400">
                              <Loader2 size={12} className="animate-spin" /> Queued
                            </span>
                          ) : isYtPublished ? (
                            <a
                              href={job.youtube_url!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 text-xs text-green-400 hover:text-green-300"
                            >
                              <CheckCircle2 size={12} /> Published <ExternalLink size={10} />
                            </a>
                          ) : (
                            <span className="text-xs text-[#8A8778]">Local</span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <button
                            onClick={() => handlePublish(job.id)}
                            disabled={isYtPublished || isQueued || !ytAccount || isLoading}
                            className="px-3 py-1.5 bg-[#BD5B39] text-[#F5F4EF] text-xs font-semibold rounded-lg hover:bg-[#D97757] transition-colors disabled:opacity-30 disabled:cursor-not-allowed inline-flex items-center gap-1"
                          >
                            {isLoading
                              ? <Loader2 size={12} className="animate-spin" />
                              : <Upload size={12} />}
                            Publish →
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
