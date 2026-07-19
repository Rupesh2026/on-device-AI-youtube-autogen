'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { ArrowRight, Mail, Lock, Eye, EyeOff, AlertCircle } from 'lucide-react';

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
      <path d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615Z" fill="#4285F4"/>
      <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18Z" fill="#34A853"/>
      <path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332Z" fill="#FBBC05"/>
      <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58Z" fill="#EA4335"/>
    </svg>
  );
}

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextPath, setNextPath] = useState('/dashboard');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next');
    if (next) setNextPath(next);
    const err = params.get('error');
    if (err) setError(err);
  }, []);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    window.location.href = nextPath;
  }

  async function handleGoogleSignIn() {
    setGoogleLoading(true);
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${nextPath}`,
      },
    });
  }

  return (
    <div className="min-h-screen bg-[#F5F4EF] flex flex-col items-center justify-center px-4">
      {/* Logo */}
      <Link href="/" className="flex items-center gap-3 mb-10">
        <div className="w-9 h-9 bg-[#BD5B39] rounded-xl flex items-center justify-center font-display font-bold text-[#F5F4EF] text-sm tracking-tight">
          RF
        </div>
        <span className="font-display font-bold text-[#2D2A26] text-lg tracking-tight">ReelForge</span>
      </Link>

      {/* Card */}
      <div className="w-full max-w-md bg-[#FFFFFF] border border-[#DEDBCF] rounded-2xl p-8">
        <div className="mb-8">
          <h1 className="font-display font-bold text-2xl text-[#2D2A26] tracking-tight mb-1">
            Welcome back
          </h1>
          <p className="text-sm text-[#8A8778]">Sign in to your ReelForge account</p>
        </div>

        {/* Error banner */}
        {error && (
          <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 mb-6">
            <AlertCircle size={16} className="text-red-400 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-red-400">{error}</p>
          </div>
        )}

        {/* Google OAuth */}
        <button
          onClick={handleGoogleSignIn}
          disabled={googleLoading}
          className="w-full flex items-center justify-center gap-3 bg-[#EDEBE3] border border-[#DEDBCF] rounded-xl py-3 text-sm font-medium text-[#2D2A26] hover:border-[#C9C6B8] hover:bg-[#DEDBCF] transition-colors disabled:opacity-50 mb-5"
        >
          <GoogleIcon />
          {googleLoading ? 'Redirecting…' : 'Continue with Google'}
        </button>

        {/* Divider */}
        <div className="flex items-center gap-4 mb-5">
          <div className="flex-1 h-px bg-[#DEDBCF]" />
          <span className="text-xs text-[#A6A395]">or</span>
          <div className="flex-1 h-px bg-[#DEDBCF]" />
        </div>

        {/* Email/password form */}
        <form onSubmit={handleSignIn} className="space-y-4">
          {/* Email */}
          <div>
            <label className="block text-xs font-medium text-[#8A8778] mb-1.5">
              Email address
            </label>
            <div className="relative">
              <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A6A395]" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl pl-10 pr-4 py-3 text-sm text-[#2D2A26] placeholder-[#A6A395] outline-none focus:border-[#BD5B39]/50 focus:ring-1 focus:ring-[#BD5B39]/20 transition-all"
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-[#8A8778]">Password</label>
              <button
                type="button"
                className="text-xs text-[#8A8778] hover:text-[#BD5B39] transition-colors"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A6A395]" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full bg-[#FFFFFF] border border-[#DEDBCF] rounded-xl pl-10 pr-10 py-3 text-sm text-[#2D2A26] placeholder-[#A6A395] outline-none focus:border-[#BD5B39]/50 focus:ring-1 focus:ring-[#BD5B39]/20 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#A6A395] hover:text-[#8A8778] transition-colors"
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={loading || !email || !password}
            className="w-full flex items-center justify-center gap-2 bg-[#BD5B39] text-[#F5F4EF] rounded-xl py-3 text-sm font-semibold hover:bg-[#D97757] disabled:opacity-40 disabled:cursor-not-allowed transition-colors mt-2"
          >
            {loading ? 'Signing in…' : <>Sign In <ArrowRight size={14} /></>}
          </button>
        </form>

        {/* Footer link */}
        <p className="text-center text-sm text-[#8A8778] mt-6">
          No account yet?{' '}
          <Link href="/auth/signup" className="text-[#BD5B39] hover:text-[#D97757] transition-colors font-medium">
            Create one free
          </Link>
        </p>
      </div>
    </div>
  );
}
