'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { ArrowRight, Mail, Lock, Eye, EyeOff, AlertCircle, CheckCircle2 } from 'lucide-react';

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

function PasswordStrength({ password }: { password: string }) {
  const checks = [
    { label: '8+ characters', pass: password.length >= 8 },
    { label: 'Uppercase letter', pass: /[A-Z]/.test(password) },
    { label: 'Number', pass: /\d/.test(password) },
  ];
  if (!password) return null;
  return (
    <div className="flex gap-3 mt-2">
      {checks.map((c) => (
        <div key={c.label} className="flex items-center gap-1">
          <div className={`w-1.5 h-1.5 rounded-full ${c.pass ? 'bg-emerald-500' : 'bg-[#DEDBCF]'}`} />
          <span className={`text-[10px] ${c.pass ? 'text-emerald-400' : 'text-[#A6A395]'}`}>{c.label}</span>
        </div>
      ))}
    </div>
  );
}

export default function SignUpPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setLoading(true);
    const { data, error } = await supabase.auth.signUp({ email, password });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    // If session exists the user is signed in immediately (email confirm disabled)
    if (data.session) {
      window.location.href = '/onboarding';
      return;
    }

    // Email confirmation required
    setConfirmed(true);
    setLoading(false);
  }

  async function handleGoogleSignUp() {
    setGoogleLoading(true);
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
      },
    });
  }

  if (confirmed) {
    return (
      <div className="min-h-screen bg-[#F5F4EF] flex flex-col items-center justify-center px-4">
        <div className="w-full max-w-md bg-[#FFFFFF] border border-[#DEDBCF] rounded-2xl p-10 text-center">
          <div className="w-14 h-14 bg-emerald-500/15 rounded-2xl flex items-center justify-center mx-auto mb-5">
            <CheckCircle2 size={26} className="text-emerald-400" />
          </div>
          <h2 className="font-display font-bold text-xl text-[#2D2A26] mb-2">Check your inbox</h2>
          <p className="text-sm text-[#8A8778] mb-6 leading-relaxed">
            We sent a confirmation link to <span className="text-[#2D2A26]">{email}</span>.
            Click it to activate your account.
          </p>
          <Link
            href="/auth/signin"
            className="text-sm text-[#BD5B39] hover:text-[#D97757] transition-colors font-medium"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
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
            Create your account
          </h1>
          <p className="text-sm text-[#8A8778]">Start automating your video content today</p>
        </div>

        {error && (
          <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 mb-6">
            <AlertCircle size={16} className="text-red-400 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-red-400">{error}</p>
          </div>
        )}

        {/* Google */}
        <button
          onClick={handleGoogleSignUp}
          disabled={googleLoading}
          className="w-full flex items-center justify-center gap-3 bg-[#EDEBE3] border border-[#DEDBCF] rounded-xl py-3 text-sm font-medium text-[#2D2A26] hover:border-[#C9C6B8] hover:bg-[#DEDBCF] transition-colors disabled:opacity-50 mb-5"
        >
          <GoogleIcon />
          {googleLoading ? 'Redirecting…' : 'Continue with Google'}
        </button>

        <div className="flex items-center gap-4 mb-5">
          <div className="flex-1 h-px bg-[#DEDBCF]" />
          <span className="text-xs text-[#A6A395]">or</span>
          <div className="flex-1 h-px bg-[#DEDBCF]" />
        </div>

        <form onSubmit={handleSignUp} className="space-y-4">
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
            <label className="block text-xs font-medium text-[#8A8778] mb-1.5">Password</label>
            <div className="relative">
              <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A6A395]" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 characters"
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
            <PasswordStrength password={password} />
          </div>

          {/* Confirm password */}
          <div>
            <label className="block text-xs font-medium text-[#8A8778] mb-1.5">
              Confirm password
            </label>
            <div className="relative">
              <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A6A395]" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Repeat your password"
                className={`w-full bg-[#FFFFFF] border rounded-xl pl-10 pr-4 py-3 text-sm text-[#2D2A26] placeholder-[#A6A395] outline-none transition-all ${
                  confirm && confirm !== password
                    ? 'border-red-500/40 focus:border-red-500/60'
                    : confirm && confirm === password
                    ? 'border-emerald-500/40 focus:border-emerald-500/60'
                    : 'border-[#DEDBCF] focus:border-[#BD5B39]/50 focus:ring-1 focus:ring-[#BD5B39]/20'
                }`}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !email || !password || !confirm}
            className="w-full flex items-center justify-center gap-2 bg-[#BD5B39] text-[#F5F4EF] rounded-xl py-3 text-sm font-semibold hover:bg-[#D97757] disabled:opacity-40 disabled:cursor-not-allowed transition-colors mt-2"
          >
            {loading ? 'Creating account…' : <>Create Account <ArrowRight size={14} /></>}
          </button>
        </form>

        <p className="text-center text-sm text-[#8A8778] mt-6">
          Already have an account?{' '}
          <Link href="/auth/signin" className="text-[#BD5B39] hover:text-[#D97757] transition-colors font-medium">
            Sign in
          </Link>
        </p>
      </div>

      <p className="text-xs text-[#A6A395] mt-6 text-center max-w-xs">
        By creating an account you agree to our Terms of Service and Privacy Policy.
      </p>
    </div>
  );
}
