'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { VideoJob } from '@reelforge/shared';
import ActivityFeed from '@/components/dashboard/ActivityFeed';

export default function Dashboard() {
  const router = useRouter();
  const [topic, setTopic] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<VideoJob['status'] | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function checkOnboarding() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: profile } = await supabase
        .from('profiles')
        .select('onboarding_completed')
        .eq('id', user.id)
        .single();

      if (profile && !profile.onboarding_completed) {
        router.push('/onboarding');
      }
    }

    checkOnboarding();

    if (jobId) {
      const interval = setInterval(async () => {

        const { data } = await supabase
          .from('video_jobs')
          .select('status, shorts_url, youtube_url')
          .eq('id', jobId)
          .single();

        if (data) {
          setJobStatus(data.status);
          if (data.shorts_url) setVideoUrl(data.shorts_url);
          if (data.status === 'completed' || data.status === 'failed') {
            setLoading(false);
            clearInterval(interval);
          }
        }
      }, 2000);
      return () => clearInterval(interval);
    }
  }, [jobId]);

  async function handleGenerate() {
    setLoading(true);
    try {
      const response = await fetch('/api/jobs/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic }),
      });

      const data = await response.json();

      if (response.ok && data.job) {
        setJobId(data.job.id);
        setJobStatus(data.job.status);
      } else {
        throw new Error(data.error || 'Error creating job');
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error creating job');
      setLoading(false);
    }
  }

  return (
    <div className="p-8 max-w-2xl mx-auto font-sans">
      <h1 className="text-3xl font-bold mb-6">ReelForge MVP-P</h1>

      {!jobId ? (
        <div className="flex gap-4">
          <input
            className="flex-1 p-2 border rounded text-black"
            placeholder="Enter a viral topic..."
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
          <button
            onClick={handleGenerate}
            className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
          >
            Generate
          </button>
        </div>
      ) : (
        <div className="border p-6 rounded-lg bg-gray-50">
          <div className="mb-4">
            <p className="text-sm text-gray-500">Job ID: {jobId}</p>
            <p className="text-lg font-medium capitalize">Status: {jobStatus}</p>
          </div>

          {loading && <div className="animate-pulse text-blue-600">Processing AI Pipeline...</div>}

          {videoUrl && (
            <div className="mt-6">
              <video src={videoUrl} controls className="w-full rounded-lg shadow-lg" />
              <a href={videoUrl} target="_blank" className="text-blue-600 underline mt-2 block">Open in R2</a>
            </div>
          )}

          {!loading && jobId && (
            <button
              onClick={() => { setJobId(null); setVideoUrl(null); setJobStatus(null); }}
              className="mt-4 text-sm text-gray-500 underline"
            >
              Create another video
            </button>
          )}
        </div>
      )}

      <div className="mt-12 border-t pt-8">
        <ActivityFeed />
      </div>
    </div>
  );
}
