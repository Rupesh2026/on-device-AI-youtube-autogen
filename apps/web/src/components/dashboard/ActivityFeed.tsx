'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

interface PublishedVideo {
  id: string;
  url: string;
  view_count: number;
  published_at: string;
}

export default function ActivityFeed() {
  const [videos, setVideos] = useState<PublishedVideo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchVideos() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase
        .from('published_videos')
        .select('*')
        .eq('user_id', user.id)
        .order('published_at', { ascending: false });

      if (error) {
        console.error('Error fetching activity feed:', error);
      } else {
        setVideos(data || []);
      }
      setLoading(false);
    }

    fetchVideos();
  }, []);

  if (loading) return <div className="text-sm text-gray-400 animate-pulse">Loading feed...</div>;

  if (videos.length === 0) {
    return (
      <div className="text-center p-8 border-2 border-dashed rounded-xl text-gray-400">
        <p>No videos published yet.</p>
        <p className="text-xs">Your first video will be auto-published tomorrow morning!</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold mb-4">Activity Feed</h2>
      <div className="grid gap-4">
        {videos.map((video) => (
          <div key={video.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-100">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-black rounded-md flex items-center justify-center text-white text-xs">
                VID
              </div>
              <div>
                <p className="font-medium text-sm">Video Published ✅</p>
                <p className="text-xs text-gray-500">{new Date(video.published_at).toLocaleDateString()}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="font-bold text-sm">{video.view_count.toLocaleString()} views</p>
              <a href={video.url} target="_blank" className="text-xs text-blue-600 underline">View Video</a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
