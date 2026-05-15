'use client';

import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import Sidebar from '@/components/dashboard/Sidebar';
import {
  Film, Play, Calendar, Clock, Loader2,
  Smartphone, Monitor, CheckCircle2, XCircle, Globe,
} from 'lucide-react';

interface VideoJob {
  id: string;
  topic: string;
  status: string;
  language: string | null;
  duration_minutes: number | null;
  shorts_url: string | null;
  youtube_url: string | null;
  created_at: string;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

function VideoCard({ job }: { job: VideoJob }) {
  const [tab, setTab]           = useState<'shorts' | 'youtube'>('shorts');
  const [expanded, setExpanded] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const src = tab === 'shorts' ? job.shorts_url : job.youtube_url;
  const isLocal = src?.startsWith('/api/videos/');

  function toggle() {
    if (expanded && videoRef.current) videoRef.current.pause();
    setExpanded((v) => !v);
  }

  return (
    <div className="bg-[#141414] border border-[#222] rounded-2xl overflow-hidden">
      {/* Card header */}
      <button
        onClick={toggle}
        className="w-full flex items-start gap-4 px-5 py-4 text-left hover:bg-[#181818] transition-colors"
      >
        <div className="w-9 h-9 bg-[#1C1C1C] rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5">
          {job.status === 'completed'
            ? <Film size={15} className="text-[#F59E0B]" />
            : job.status === 'failed'
            ? <XCircle size={15} className="text-red-400" />
            : <Loader2 size={15} className="text-[#888880] animate-spin" />
          }
        </div>

        <div className="flex-1 min-w-0">
          <p className="font-medium text-[#F0EDE8] text-sm truncate">{job.topic}</p>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            <span className="flex items-center gap-1 text-[10px] text-[#555]">
              <Calendar size={9} /> {formatDate(job.created_at)}
            </span>
            {job.duration_minutes && (
              <span className="flex items-center gap-1 text-[10px] text-[#555]">
                <Clock size={9} /> {job.duration_minutes} min
              </span>
            )}
            {job.language && (
              <span className="text-[10px] text-[#555] uppercase font-mono">
                {job.language}
              </span>
            )}
            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${
              job.status === 'completed' ? 'bg-emerald-500/10 text-emerald-400' :
              job.status === 'failed'    ? 'bg-red-500/10 text-red-400' :
              'bg-[#F59E0B]/10 text-[#F59E0B]'
            }`}>
              {job.status}
            </span>
          </div>
        </div>

        {job.status === 'completed' && (
          <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors ${
            expanded ? 'bg-[#F59E0B]/15 text-[#F59E0B]' : 'bg-[#1C1C1C] text-[#555]'
          }`}>
            <Play size={12} />
          </div>
        )}
      </button>

      {/* Expanded video player */}
      {expanded && job.status === 'completed' && (
        <div className="border-t border-[#1E1E1E]">
          {/* Format tabs */}
          <div className="flex border-b border-[#1E1E1E]">
            <button
              onClick={() => setTab('shorts')}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${
                tab === 'shorts'
                  ? 'border-[#F59E0B] text-[#F59E0B]'
                  : 'border-transparent text-[#555] hover:text-[#888880]'
              }`}
            >
              <Smartphone size={11} /> Shorts (9:16)
            </button>
            <button
              onClick={() => setTab('youtube')}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${
                tab === 'youtube'
                  ? 'border-[#F59E0B] text-[#F59E0B]'
                  : 'border-transparent text-[#555] hover:text-[#888880]'
              }`}
            >
              <Monitor size={11} /> YouTube (16:9)
            </button>
          </div>

          {/* Player */}
          <div className="p-4 bg-[#0D0D0D]">
            {src ? (
              <>
                <video
                  ref={videoRef}
                  key={src}
                  src={src}
                  controls
                  className={`w-full rounded-xl bg-black ${
                    tab === 'shorts' ? 'max-h-[70vh] aspect-[9/16] mx-auto' : 'aspect-video'
                  }`}
                />
                <div className="flex items-center justify-between mt-3 px-1">
                  <div className="flex items-center gap-1.5 text-[10px] text-[#444]">
                    {isLocal
                      ? <><CheckCircle2 size={9} className="text-emerald-500" /> Stored locally</>
                      : <><Globe size={9} className="text-[#F59E0B]" /> YouTube</>
                    }
                  </div>
                  <a
                    href={src}
                    download
                    className="text-[10px] text-[#555] hover:text-[#F59E0B] transition-colors"
                  >
                    Download →
                  </a>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-center h-32 text-xs text-[#444]">
                No {tab} file available
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function VideosPage() {
  const [jobs, setJobs]       = useState<VideoJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter]   = useState<'all' | 'completed' | 'failed'>('all');

  useEffect(() => {
    (async () => {
      setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data } = await supabase
        .from('video_jobs')
        .select('id, topic, status, language, duration_minutes, shorts_url, youtube_url, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100);

      if (data) setJobs(data as VideoJob[]);
      setLoading(false);
    })();
  }, []);

  const filtered = jobs.filter((j) =>
    filter === 'all' ? true : j.status === filter,
  );

  const counts = {
    all:       jobs.length,
    completed: jobs.filter((j) => j.status === 'completed').length,
    failed:    jobs.filter((j) => j.status === 'failed').length,
  };

  return (
    <div className="flex min-h-screen bg-[#0B0B0B] font-sans">
      <Sidebar />

      <main className="ml-56 flex-1 min-h-screen flex flex-col">
        {/* Header */}
        <header className="sticky top-0 z-30 bg-[#0B0B0B]/90 backdrop-blur-md border-b border-[#222] px-8 py-4 flex items-center justify-between">
          <div>
            <h1 className="font-display font-bold text-[#F0EDE8] text-base">Videos</h1>
            <p className="text-xs text-[#888880] mt-0.5">
              All generated videos stored locally on this machine
            </p>
          </div>
        </header>

        <div className="flex-1 px-8 py-8 max-w-4xl w-full space-y-6">
          {/* Filter tabs */}
          <div className="flex gap-1 bg-[#111] border border-[#222] rounded-xl p-1 w-fit">
            {(['all', 'completed', 'failed'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium transition-colors capitalize ${
                  filter === f
                    ? 'bg-[#1C1C1C] text-[#F0EDE8] shadow-sm'
                    : 'text-[#555] hover:text-[#888880]'
                }`}
              >
                {f}
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  filter === f ? 'bg-[#2A2A2A] text-[#888880]' : 'text-[#444]'
                }`}>
                  {counts[f]}
                </span>
              </button>
            ))}
          </div>

          {/* List */}
          {loading ? (
            <div className="flex items-center gap-3 text-sm text-[#555]">
              <Loader2 size={14} className="animate-spin" /> Loading videos…
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-12 h-12 bg-[#141414] border border-[#222] rounded-2xl flex items-center justify-center mb-4">
                <Film size={20} className="text-[#333]" />
              </div>
              <p className="text-sm text-[#555]">No videos yet</p>
              <p className="text-xs text-[#333] mt-1">
                Generate your first video from the Dashboard
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((job) => (
                <VideoCard key={job.id} job={job} />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
