import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export default function RoadmapCalendar() {
  const [roadmap, setRoadmap] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchRoadmap() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { data, error } = await supabase
          .from('roadmap_items')
          .select('*')
          .eq('roadmaps.user_id', user.id)
          .order('day', { ascending: true });

        if (error) throw error;
        setRoadmap(data || []);
      } catch (e) {
        console.error('Failed to fetch roadmap', e);
      } finally {
        setLoading(false);
      }
    }
    fetchRoadmap();
  }, []);

  return (
    <div className="p-8 bg-black text-white min-h-screen font-sans">
      <h1 className="text-4xl font-bold mb-8">Your 30-Day Viral Roadmap</h1>

      {loading ? (
        <div className="flex items-center justify-center h-64 animate-pulse text-gray-500">
          Generating your content empire...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {roadmap.map((day) => (
            <div key={day.id} className="p-4 bg-zinc-900 border border-zinc-800 rounded-2xl hover:border-white transition group">
              <div className="text-xs text-gray-500 mb-2 uppercase font-bold">Day {day.day}</div>
              <div className="text-sm font-bold mb-2 group-hover:text-blue-400 transition">{day.hook}</div>
              <div className="text-xs text-gray-400 line-clamp-3">{day.angle}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

