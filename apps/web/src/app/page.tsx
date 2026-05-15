import React from 'react';
import Link from 'next/link';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans selection:bg-blue-500/30">
      <nav className="fixed top-0 w-full z-50 border-b border-white/10 bg-[#0a0a0a]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-gradient-to-tr from-blue-600 to-indigo-400 rounded-lg flex items-center justify-center font-bold text-white">
              RF
            </div>
            <span className="text-xl font-bold tracking-tighter">ReelForge</span>
          </div>
          <div className="hidden md:flex gap-8 items-center text-sm font-medium text-gray-400">
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <a href="#roadmap" className="hover:text-white transition-colors">Roadmap</a>
            <a href="#pricing" className="hover:text-white transition-colors">Pricing</a>
          </div>
          <div className="flex gap-4 items-center">
            <Link href="/dashboard" className="text-sm font-medium text-gray-400 hover:text-white transition-colors">
              Sign in
            </Link>
            <Link 
              href="/dashboard" 
              className="bg-white text-black px-4 py-2 rounded-full text-sm font-bold hover:bg-gray-200 transition-all hover:scale-105 active:scale-95"
            >
              Get Started
            </Link>
          </div>
        </div>
      </nav>

      <section className="relative pt-32 pb-20 px-6 overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-full max-w-6xl">
          <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-600/20 blur-[120px] rounded-full" />
          <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-indigo-600/20 blur-[120px] rounded-full" />
        </div>

        <div className="relative max-w-5xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-medium text-blue-400 mb-6">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
            </span>
            v1.0 MVP-P is now live
          </div>
          
          <h1 className="text-5xl md:text-7xl font-extrabold tracking-tight mb-8 leading-[1.1] bg-clip-text text-transparent bg-gradient-to-b from-white to-gray-400">
            Automate Your Viral Content <br />
            <span className="text-blue-500">with Local AI Power.</span>
          </h1>
          
          <p className="text-lg md:text-xl text-gray-400 mb-12 max-w-2xl mx-auto leading-relaxed">
            Generate 30 days of high-impact Shorts and Reels using Gemma AI, 
            completely on your hardware. Zero cloud fees, total privacy, infinite growth.
          </p>
          
          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
            <Link 
              href="/dashboard" 
              className="w-full sm:w-auto bg-blue-600 text-white px-8 py-4 rounded-2xl text-lg font-bold hover:bg-blue-500 transition-all hover:scale-105 hover:shadow-[0_0_20px_rgba(37,99,235,0.4)] active:scale-95"
            >
              Start Generating Now
            </Link>
            <button className="w-full sm:w-auto bg-white/5 border border-white/10 text-white px-8 py-4 rounded-2xl text-lg font-bold hover:bg-white/10 transition-all active:scale-95">
              Watch Demo
            </button>
          </div>

          <div className="mt-20 relative max-w-4xl mx-auto p-2 bg-white/5 rounded-3xl border border-white/10 backdrop-blur-sm shadow-2xl">
            <div className="aspect-video bg-gray-900 rounded-2xl border border-white/5 overflow-hidden flex items-center justify-center text-gray-600 font-medium">
               <div className="text-center">
                 <div className="text-4xl mb-2">??</div>
                 <p>Dashboard Preview Rendering...</p>
               </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="py-24 bg-[#0f0f0f] px-6 border-y border-white/5">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">Engineered for Virality</h2>
            <p className="text-gray-400 max-w-2xl mx-auto">
              Combining the latest in local LLMs with automated video production pipelines.
            </p>
          </div>
          
          <div className="grid md:grid-cols-3 gap-8">
            {[
              {
                title: "Local AI Power",
                desc: "Powered by Gemma via Ollama. Your data stays on your machine, ensuring maximum privacy and zero API costs.",
                icon: "?",
                color: "text-blue-400"
              },
              {
                title: "30-Day Roadmaps",
                desc: "Stop guessing. Get a complete content strategy with hooks, angles, and CTAs generated specifically for your niche.",
                icon: "??",
                color: "text-indigo-400"
              },
              {
                title: "Auto-Publishing",
                desc: "Set it and forget it. Our background worker handles the rendering and publishing while you sleep.",
                icon: "??",
                color: "text-purple-400"
              }
            ].map((feat, i) => (
              <div key={i} className="group p-8 rounded-3xl bg-white/5 border border-white/10 hover:border-blue-500/50 transition-all hover:bg-white/[0.07]">
                <div className={`text-4xl mb-6 ${feat.color}`}>{feat.icon}</div>
                <h3 className="text-xl font-bold mb-3">{feat.title}</h3>
                <p className="text-gray-400 leading-relaxed">{feat.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-24 px-6 text-center relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-blue-600/10" />
        <div className="relative max-w-3xl mx-auto">
          <h2 className="text-4xl md:text-5xl font-bold mb-6">Ready to dominate the feed?</h2>
          <p className="text-xl text-gray-400 mb-10">
            Join the early adopters of the Local-AI content revolution.
          </p>
          <Link 
            href="/dashboard" 
            className="inline-block bg-white text-black px-10 py-5 rounded-2xl text-xl font-bold hover:bg-gray-200 transition-all hover:scale-105 active:scale-95 shadow-xl"
          >
            Create Your First Video
          </Link>
        </div>
      </section>

      <footer className="py-12 text-center border-t border-white/10 text-sm text-gray-500">
        <div className="flex justify-center gap-6 mb-6">
          <a href="#" className="hover:text-white transition-colors">Twitter</a>
          <a href="#" className="hover:text-white transition-colors">YouTube</a>
          <a href="#" className="hover:text-white transition-colors">GitHub</a>
        </div>
        <p> {new Date().getFullYear()} ReelForge AI. Built for the local AI era.</p>
      </footer>
    </div>
  );
}
