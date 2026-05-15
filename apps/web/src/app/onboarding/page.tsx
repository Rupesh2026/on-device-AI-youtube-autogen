import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function OnboardingPage() {
  const [topic, setTopic] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleComplete() {
    if (!topic) return;
    setLoading(true);

    try {
      // 1. Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('No authenticated user found');

      // 2. Update profile
      const { error: profileError } = await supabase
        .from('profiles')
        .upsert({
          id: user.id,
          topic: topic,
          onboarding_completed: true,
        });

      if (profileError) throw profileError;

      // 3. Trigger roadmap generation
      const { error: triggerError } = await supabase.rpc('trigger_roadmap_generation', {
        user_id: user.id,
        topic: topic
      });
      // Since I just created a Next.js API route instead of an RPC function,
      // I should use fetch instead.

      await fetch('/api/roadmap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, topic }),
      });

      router.push('/dashboard');
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-white p-6">
      <div className="max-w-md w-full space-y-8 text-center">
        <div className="space-y-2">
          <h1 className="text-4xl font-extrabold tracking-tight">Welcome to ReelForge</h1>
          <p className="text-gray-500">Let's build your 30-day viral strategy.</p>
        </div>

        <div className="space-y-4">
          <div className="text-left">
            <label className="text-sm font-medium text-gray-700 mb-1 block">
              What is your content topic?
            </label>
            <input
              className="w-full p-3 border rounded-lg text-black focus:ring-2 focus:ring-black outline-none transition-all"
              placeholder="e.g. AI Productivity, Minimalist Living, Stoicism..."
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </div>

          <button
            onClick={handleComplete}
            disabled={loading || !topic}
            className="w-full bg-black text-white py-3 rounded-lg font-semibold hover:bg-gray-800 transition-all disabled:bg-gray-300 disabled:cursor-not-allowed"
          >
            {loading ? 'Generating Roadmap...' : 'Start My Journey'}
          </button>
        </div>

        <p className="text-xs text-gray-400">
          Your AI-powered 30-day calendar will be ready in a few moments.
        </p>
      </div>
    </div>
  );
}
