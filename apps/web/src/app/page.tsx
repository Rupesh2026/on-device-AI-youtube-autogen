import React from 'react';
import Link from 'next/link';
import {
  ArrowRight, Play, Cpu, CalendarDays, Mic,
  Film, Type, Upload, Check,
} from 'lucide-react';

// ─── Data ─────────────────────────────────────────────────────────

const FEATURES = [
  {
    icon: Cpu,
    title: 'Local AI Core',
    desc: 'Gemma 4 runs entirely on your hardware via Ollama. Zero cloud fees, total privacy, instant iteration cycles.',
  },
  {
    icon: CalendarDays,
    title: '30-Day Roadmaps',
    desc: 'Generate complete content strategies with viral hooks, angles, and CTAs tailored precisely to your niche.',
  },
  {
    icon: Mic,
    title: 'Neural Voice Engine',
    desc: 'Microsoft edge-tts and Kokoro TTS produce studio-quality narration with automatic audio post-processing.',
  },
  {
    icon: Film,
    title: 'Automated B-Roll',
    desc: 'Pexels API fetches contextually relevant footage for every scene. Trimmed, normalized, and composited.',
  },
  {
    icon: Type,
    title: 'AI Captions',
    desc: 'Whisper generates word-level captions burned directly into video via ASS filter for maximum retention.',
  },
  {
    icon: Upload,
    title: 'Auto-Publishing',
    desc: 'Background worker handles rendering and uploads to YouTube, Instagram, and TikTok on your schedule.',
  },
];

const STEPS = [
  {
    num: '01',
    title: 'Enter Your Niche',
    desc: 'One-time setup: define your topic, audience, and tone. ReelForge builds the strategy from there.',
  },
  {
    num: '02',
    title: 'AI Builds the Pipeline',
    desc: 'Gemma writes the script. TTS narrates. B-roll is fetched. Captions are burned. Entirely local.',
  },
  {
    num: '03',
    title: 'Published Automatically',
    desc: 'The video renders on your machine and uploads to your channels on the schedule you define.',
  },
];

const TIERS = [
  {
    name: 'Starter',
    price: 'Free',
    period: null,
    tagline: 'For solo creators just getting started.',
    features: ['1 channel', '5 videos / month', 'Cloud-assisted AI', 'Basic analytics'],
    cta: 'Start Free',
    highlight: false,
  },
  {
    name: 'Pro',
    price: '$29',
    period: '/mo',
    tagline: 'For serious creators and faceless operators.',
    features: ['5 channels', 'Unlimited videos', 'Advanced automation', 'Analytics dashboard', 'Priority support'],
    cta: 'Start Pro Trial',
    highlight: false,
  },
  {
    name: 'BYOC Studio',
    price: '$79',
    period: '/mo',
    tagline: 'Full local AI. No limits. Agency-grade.',
    features: [
      'Unlimited channels',
      'Local model execution',
      'Offline generation',
      'Voice cloning',
      'White-label',
      'Agency workflows',
    ],
    cta: 'Go Full Local',
    highlight: true,
  },
];

// ─── Page ─────────────────────────────────────────────────────────

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#F5F4EF] text-[#2D2A26] font-sans">

      {/* ── NAV ── */}
      <nav className="fixed top-0 inset-x-0 z-50 border-b border-[#FFFFFF] bg-[#F5F4EF]/92 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-[#BD5B39] rounded-lg flex items-center justify-center font-display font-bold text-[#F5F4EF] text-sm tracking-tight">
              RF
            </div>
            <span className="font-display font-bold text-[#2D2A26] tracking-tight">ReelForge</span>
          </div>

          <div className="hidden md:flex items-center gap-8 text-sm text-[#8A8778]">
            <a href="#features"      className="hover:text-[#2D2A26] transition-colors">Features</a>
            <a href="#how-it-works"  className="hover:text-[#2D2A26] transition-colors">How It Works</a>
            <a href="#pricing"       className="hover:text-[#2D2A26] transition-colors">Pricing</a>
          </div>

          <div className="flex items-center gap-4">
            <Link
              href="/auth/signin"
              className="hidden md:block text-sm text-[#8A8778] hover:text-[#2D2A26] transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/auth/signup"
              className="flex items-center gap-1.5 bg-[#BD5B39] text-[#F5F4EF] px-4 py-2 rounded-lg text-sm font-semibold hover:bg-[#D97757] transition-colors"
            >
              Get Started <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </nav>

      {/* ── HERO ── */}
      <section className="relative pt-40 pb-24 px-6 overflow-hidden">
        {/* Ambient glows — amber, not blue/purple */}
        <div className="absolute top-0 left-1/3 w-[700px] h-[700px] bg-[#BD5B39]/5 blur-[160px] rounded-full pointer-events-none" />
        <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] bg-[#9A5540]/7 blur-[140px] rounded-full pointer-events-none" />

        <div className="relative max-w-5xl mx-auto text-center">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[#BD5B39]/22 bg-[#BD5B39]/7 text-[#D97757] text-xs font-medium mb-8">
            <span className="relative flex h-2 w-2 flex-shrink-0">
              <span className="animate-ping absolute h-full w-full rounded-full bg-[#BD5B39] opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#BD5B39]" />
            </span>
            v1.0 MVP-P — Live in Early Access
          </div>

          {/* Headline */}
          <h1 className="font-display font-extrabold text-[clamp(2.4rem,6vw,4.2rem)] leading-[1.05] tracking-tight text-[#2D2A26] mb-6">
            Your Local AI Studio<br />
            for <span className="text-[#BD5B39]">Viral Video</span> at Scale.
          </h1>

          {/* Subhead */}
          <p className="text-lg md:text-xl text-[#8A8778] mb-10 max-w-2xl mx-auto leading-relaxed">
            ReelForge automates scripting, narration, B-roll, captions, and publishing —
            entirely powered by Gemma AI running on your own hardware. Zero cloud fees.
          </p>

          {/* CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-20">
            <Link
              href="/dashboard"
              className="flex items-center justify-center gap-2 bg-[#BD5B39] text-[#F5F4EF] px-8 py-4 rounded-xl font-semibold text-base hover:bg-[#D97757] transition-colors w-full sm:w-auto"
            >
              Start Generating <ArrowRight size={16} />
            </Link>
            <button className="flex items-center justify-center gap-2 border border-[#DEDBCF] bg-[#FFFFFF] text-[#2D2A26] px-8 py-4 rounded-xl font-semibold text-base hover:border-[#C9C6B8] hover:bg-[#EDEBE3] transition-colors w-full sm:w-auto">
              <Play size={15} className="text-[#BD5B39]" />
              Watch Demo
            </button>
          </div>

          {/* Dashboard mockup */}
          <div className="border border-[#DEDBCF] rounded-2xl overflow-hidden shadow-[0_0_100px_rgba(217,119,87,0.05)]">
            {/* Window chrome */}
            <div className="flex items-center gap-2 px-5 py-3.5 bg-[#FFFFFF] border-b border-[#DEDBCF]">
              <div className="flex gap-1.5">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="w-3 h-3 rounded-full bg-[#DEDBCF]" />
                ))}
              </div>
              <div className="flex-1 h-5 mx-6 bg-[#EDEBE3] rounded" />
            </div>

            {/* Mock content */}
            <div className="p-5 bg-[#F5F4EF] space-y-4">
              <div className="grid grid-cols-4 gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="bg-[#FFFFFF] border border-[#FFFFFF] rounded-xl p-4">
                    <div className={`h-5 w-8 rounded mb-2 ${i === 0 ? 'bg-[#BD5B39]/28' : 'bg-[#EDEBE3]'}`} />
                    <div className="h-2.5 w-14 bg-[#EDEBE3] rounded" />
                  </div>
                ))}
              </div>

              <div className="bg-[#FFFFFF] border border-[#FFFFFF] rounded-xl p-5">
                <div className="h-3 w-36 bg-[#EDEBE3] rounded mb-4" />
                <div className="flex gap-3">
                  <div className="flex-1 h-10 bg-[#EDEBE3] border border-[#DEDBCF] rounded-xl" />
                  <div className="w-28 h-10 bg-[#BD5B39]/30 rounded-xl" />
                </div>
              </div>

              <div className="space-y-2.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-3 bg-[#FFFFFF] border border-[#FFFFFF] rounded-xl px-4 py-3">
                    <div className="w-9 h-9 bg-[#EDEBE3] rounded-lg flex-shrink-0" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-2.5 w-3/4 bg-[#EDEBE3] rounded" />
                      <div className="h-2 w-1/2 bg-[#EDEBE3] rounded" />
                    </div>
                    <div className={`h-2.5 w-10 rounded ${i === 0 ? 'bg-[#BD5B39]/18' : 'bg-[#EDEBE3]'}`} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── STATS BAND ── */}
      <div className="border-y border-[#FFFFFF] bg-[#F5F4EF] py-8 px-6">
        <div className="max-w-4xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
          {[
            { num: '10K+', label: 'Videos Generated' },
            { num: '500+', label: 'Active Creators'  },
            { num: '100%', label: 'Private & Local'  },
            { num: '$0',   label: 'Cloud AI Cost'    },
          ].map((s) => (
            <div key={s.label}>
              <div className="font-display font-bold text-2xl text-[#BD5B39] mb-1">{s.num}</div>
              <div className="text-sm text-[#8A8778]">{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── FEATURES ── */}
      <section id="features" className="py-28 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-display font-bold text-[clamp(1.8rem,4vw,2.4rem)] tracking-tight mb-4">
              Everything You Need to Dominate
            </h2>
            <p className="text-[#8A8778] max-w-xl mx-auto text-base leading-relaxed">
              A complete production pipeline from script to published video — automated, private, and local.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-5">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="group bg-[#FFFFFF] border border-[#FFFFFF] rounded-2xl p-7 hover:border-[#BD5B39]/28 hover:bg-[#FBEEE6] transition-all duration-300"
              >
                <div className="w-10 h-10 bg-[#BD5B39]/9 rounded-xl flex items-center justify-center mb-5">
                  <f.icon size={19} className="text-[#BD5B39]" />
                </div>
                <h3 className="font-display font-semibold text-[#2D2A26] text-sm mb-2">{f.title}</h3>
                <p className="text-[#8A8778] text-sm leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ── */}
      <section id="how-it-works" className="py-28 px-6 border-y border-[#FFFFFF] bg-[#F5F4EF]">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-display font-bold text-[clamp(1.8rem,4vw,2.4rem)] tracking-tight mb-4">
              From Idea to Published in Minutes
            </h2>
            <p className="text-[#8A8778] max-w-lg mx-auto text-base">
              Three steps, fully automated. Set the niche — ReelForge handles the rest.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-10 relative">
            {STEPS.map((step, i) => (
              <div key={step.num} className="relative">
                {i < STEPS.length - 1 && (
                  <div className="hidden md:block absolute top-8 left-full w-full h-px border-t border-dashed border-[#DEDBCF] -translate-x-1/2" />
                )}
                <div className="w-16 h-16 bg-[#FFFFFF] border border-[#DEDBCF] rounded-2xl flex items-center justify-center mb-6">
                  <span className="font-display font-bold text-xl text-[#BD5B39]">{step.num}</span>
                </div>
                <h3 className="font-display font-semibold text-[#2D2A26] text-base mb-2">{step.title}</h3>
                <p className="text-[#8A8778] text-sm leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── PRICING ── */}
      <section id="pricing" className="py-28 px-6">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-display font-bold text-[clamp(1.8rem,4vw,2.4rem)] tracking-tight mb-4">
              Pick Your Plan
            </h2>
            <p className="text-[#8A8778]">Start free. Scale when you need more.</p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`rounded-2xl p-8 flex flex-col ${
                  tier.highlight
                    ? 'bg-[#FBEEE6] border border-[#BD5B39]/20 [border-top-width:2px] [border-top-color:#BD5B39]'
                    : 'bg-[#FFFFFF] border border-[#FFFFFF]'
                }`}
              >
                <div className="mb-7">
                  <div className="flex items-center justify-between mb-3">
                    <span
                      className={`font-display font-bold text-xs tracking-widest uppercase ${
                        tier.highlight ? 'text-[#BD5B39]' : 'text-[#8A8778]'
                      }`}
                    >
                      {tier.name}
                    </span>
                    {tier.highlight && (
                      <span className="text-[10px] font-semibold bg-[#BD5B39]/10 text-[#D97757] px-2.5 py-0.5 rounded-full">
                        Most Popular
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1 mb-2">
                    <span className="font-display font-extrabold text-3xl text-[#2D2A26]">{tier.price}</span>
                    {tier.period && <span className="text-[#8A8778] text-sm">{tier.period}</span>}
                  </div>
                  <p className="text-[#8A8778] text-sm">{tier.tagline}</p>
                </div>

                <ul className="space-y-3 mb-8 flex-1">
                  {tier.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5 text-sm text-[#8A8778]">
                      <Check size={14} className="text-[#BD5B39] flex-shrink-0 mt-0.5" />
                      {feat}
                    </li>
                  ))}
                </ul>

                <Link
                  href="/dashboard"
                  className={`block text-center py-3 rounded-xl text-sm font-semibold transition-colors ${
                    tier.highlight
                      ? 'bg-[#BD5B39] text-[#F5F4EF] hover:bg-[#D97757]'
                      : 'bg-[#EDEBE3] border border-[#DEDBCF] text-[#2D2A26] hover:bg-[#DEDBCF] hover:border-[#C9C6B8]'
                  }`}
                >
                  {tier.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA BAND ── */}
      <section className="py-24 px-6 border-y border-[#FFFFFF] bg-[#F5F4EF] overflow-hidden relative">
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-[600px] h-[400px] bg-[#BD5B39]/4 blur-[120px] rounded-full" />
        </div>
        <div className="relative max-w-3xl mx-auto text-center">
          <h2 className="font-display font-extrabold text-[clamp(2rem,5vw,3.2rem)] tracking-tight mb-6">
            Ready to Automate<br />Your Content?
          </h2>
          <p className="text-[#8A8778] text-lg mb-10">
            Join creators who are posting daily without touching an editor.
          </p>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 bg-[#BD5B39] text-[#F5F4EF] px-10 py-5 rounded-xl font-semibold text-lg hover:bg-[#D97757] transition-colors"
          >
            Create Your First Video <ArrowRight size={18} />
          </Link>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="py-12 px-6 border-t border-[#FFFFFF]">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 bg-[#BD5B39] rounded-md flex items-center justify-center font-display font-bold text-[#F5F4EF] text-xs">
              RF
            </div>
            <span className="font-display font-semibold text-sm text-[#8A8778]">ReelForge</span>
          </div>

          <div className="flex items-center gap-8 text-sm text-[#8A8778]">
            <a href="#features"  className="hover:text-[#2D2A26] transition-colors">Features</a>
            <a href="#pricing"   className="hover:text-[#2D2A26] transition-colors">Pricing</a>
            <a href="#"          className="hover:text-[#2D2A26] transition-colors">Twitter</a>
            <a href="#"          className="hover:text-[#2D2A26] transition-colors">GitHub</a>
          </div>

          <p className="text-xs text-[#8A8778]">
            © {new Date().getFullYear()} ReelForge AI. Built for the local AI era.
          </p>
        </div>
      </footer>
    </div>
  );
}
