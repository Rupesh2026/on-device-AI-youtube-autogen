'use client';

import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import Sidebar from '@/components/dashboard/Sidebar';
import { Film, Upload, Globe, Calendar, Loader2 } from 'lucide-react';

const LANG_FLAGS: Record<string, string> = {
  en: '🇺🇸', es: '🇪🇸', fr: '🇫🇷', de: '🇩🇪', it: '🇮🇹', pt: '🇧🇷', hi: '🇮🇳',
};

function StatCard({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: number | string }) {
  return (
    <div className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl p-5">
      <div className="flex items-center gap-2 mb-3">
        <Icon size={16} className="text-[#BD5B39]" />
        <span className="text-xs text-[#8A8778] uppercase tracking-wide">{label}</span>
      </div>
      <span className="font-display text-3xl font-bold text-[#2D2A26]">{value}</span>
    </div>
  );
}

export default function AnalyticsPage() {
  const [jobs, setJobs] = useState<{ id: string; created_at: string; language: string }[]>([]);
  const [publishedCount, setPublishedCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [{ data: jobsData }, { count }] = await Promise.all([
        supabase
          .from('video_jobs')
          .select('id, created_at, language')
          .eq('status', 'completed'),
        supabase
          .from('published_videos')
          .select('id', { count: 'exact', head: true }),
      ]);
      setJobs(jobsData ?? []);
      setPublishedCount(count ?? 0);
      setLoading(false);
    })();
  }, []);

  const totalVideos = jobs.length;
  const uniqueLangs = new Set(jobs.map((j) => j.language)).size;
  const now = new Date();
  const thisMonth = jobs.filter((j) => {
    const d = new Date(j.created_at);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }).length;

  const langCounts: Record<string, number> = {};
  jobs.forEach((j) => { langCounts[j.language] = (langCounts[j.language] ?? 0) + 1; });
  const langEntries = Object.entries(langCounts).sort((a, b) => b[1] - a[1]);

  const days30: Record<string, number> = {};
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    days30[d.toISOString().slice(0, 10)] = 0;
  }
  jobs.forEach((j) => {
    const key = j.created_at.slice(0, 10);
    if (key in days30) days30[key]++;
  });
  const dayEntries = Object.entries(days30);
  const maxCount = Math.max(1, ...Object.values(days30));

  return (
    <div className="flex h-screen bg-[#F5F4EF] overflow-hidden">
      <Sidebar />
      <main className="flex-1 ml-56 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-8 py-8">
          <div className="mb-8">
            <h1 className="font-display text-2xl font-bold text-[#2D2A26]">Analytics</h1>
            <p className="text-[#8A8778] text-sm mt-1">Track your content output and publishing performance.</p>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 size={24} className="animate-spin text-[#8A8778]" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                <StatCard icon={Film} label="Total Videos" value={totalVideos} />
                <StatCard icon={Upload} label="Published" value={publishedCount} />
                <StatCard icon={Globe} label="Languages" value={uniqueLangs} />
                <StatCard icon={Calendar} label="This Month" value={thisMonth} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl p-5">
                  <h2 className="font-display text-sm font-semibold text-[#2D2A26] mb-4">Content by Language</h2>
                  {langEntries.length === 0 ? (
                    <p className="text-[#8A8778] text-sm">No data yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {langEntries.map(([lang, count]) => (
                        <div key={lang}>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs text-[#2D2A26]">
                              {LANG_FLAGS[lang] ?? '🌐'} {lang.toUpperCase()}
                            </span>
                            <span className="text-xs text-[#8A8778]">{count}</span>
                          </div>
                          <div className="h-1.5 bg-[#FFFFFF] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#BD5B39] rounded-full transition-all"
                              style={{ width: `${(count / totalVideos) * 100}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl p-5">
                  <h2 className="font-display text-sm font-semibold text-[#2D2A26] mb-4">
                    Videos Generated — Last 30 Days
                  </h2>
                  <div className="flex items-end gap-0.5 h-24">
                    {dayEntries.map(([date, count]) => (
                      <div
                        key={date}
                        title={`${date}: ${count} video${count !== 1 ? 's' : ''}`}
                        className="flex-1 bg-[#BD5B39]/20 hover:bg-[#BD5B39]/60 rounded-sm transition-colors cursor-default"
                        style={{
                          height: `${(count / maxCount) * 100}%`,
                          minHeight: count > 0 ? '4px' : '2px',
                        }}
                      />
                    ))}
                  </div>
                  <div className="flex justify-between mt-2 text-xs text-[#A6A395]">
                    <span>{dayEntries[0]?.[0]?.slice(5)}</span>
                    <span>Today</span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
