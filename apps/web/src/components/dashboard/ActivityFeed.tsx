'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Film, Eye, ExternalLink } from 'lucide-react';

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
      if (!user) { setLoading(false); return; }

      const { data, error } = await supabase
        .from('published_videos')
        .select('*')
        .eq('user_id', user.id)
        .order('published_at', { ascending: false });

      if (error) console.error('ActivityFeed error:', error);
      setVideos(data ?? []);
      setLoading(false);
    }
    fetchVideos();
  }, []);

  if (loading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl px-5 py-4 flex items-center gap-4 animate-pulse">
            <div className="w-10 h-10 bg-[#EDEBE3] rounded-lg flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-2.5 w-2/3 bg-[#DEDBCF] rounded" />
              <div className="h-2 w-1/3 bg-[#EDEBE3] rounded" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (videos.length === 0) {
    return (
      <div className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl px-6 py-10 text-center">
        <div className="w-10 h-10 bg-[#EDEBE3] rounded-xl flex items-center justify-center mx-auto mb-3">
          <Film size={18} className="text-[#A6A395]" />
        </div>
        <p className="text-sm text-[#8A8778]">No videos published yet.</p>
        <p className="text-xs text-[#A6A395] mt-1">Your first video will appear here once published.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {videos.map((video) => (
        <div
          key={video.id}
          className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl px-5 py-4 flex items-center gap-4 hover:border-[#DEDBCF] transition-colors"
        >
          <div className="w-10 h-10 bg-[#EDEBE3] rounded-lg flex items-center justify-center flex-shrink-0">
            <Film size={16} className="text-[#8A8778]" />
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-[#2D2A26] truncate">Video Published</p>
            <p className="text-xs text-[#8A8778] mt-0.5">
              {new Date(video.published_at).toLocaleDateString('en-US', {
                month: 'short', day: 'numeric', year: 'numeric',
              })}
            </p>
          </div>

          <div className="flex items-center gap-4 flex-shrink-0">
            <div className="flex items-center gap-1.5 text-sm text-[#2D2A26]">
              <Eye size={13} className="text-[#8A8778]" />
              <span className="font-medium">{video.view_count.toLocaleString()}</span>
            </div>
            <a
              href={video.url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-xs text-[#BD5B39] hover:text-[#D97757] transition-colors"
            >
              View <ExternalLink size={11} />
            </a>
          </div>
        </div>
      ))}
    </div>
  );
}
