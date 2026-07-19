'use client';

import React, { useState, useEffect } from "react";
import Sidebar from "@/components/dashboard/Sidebar";
import { supabase } from "@/lib/supabase";
import {
  Youtube,
  Instagram,
  Facebook,
  Twitter,
  Music2,
  Link2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink
} from "lucide-react";

const SOCIAL_PLATFORMS = [
  { id: "youtube", name: "YouTube", icon: Youtube, color: "text-red-500", bgColor: "bg-red-500/10", borderColor: "border-red-500/20" },
  { id: "instagram", name: "Instagram", icon: Instagram, color: "text-pink-500", bgColor: "bg-pink-500/10", borderColor: "border-pink-500/20" },
  { id: "tiktok", name: "TikTok", icon: Music2, color: "text-cyan-400", bgColor: "bg-cyan-400/10", borderColor: "border-cyan-400/20" },
  { id: "facebook", name: "Facebook", icon: Facebook, color: "text-blue-600", bgColor: "bg-blue-600/10", borderColor: "border-blue-600/20" },
  { id: "x", name: "X (Twitter)", icon: Twitter, color: "text-slate-200", bgColor: "bg-slate-200/10", borderColor: "border-slate-200/20" },
];

export default function SocialMediaPage() {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchAccounts() {
      setLoading(true);
      const { data, error } = await supabase
        .from("social_accounts")
        .select("*")
        .order("created_at", { ascending: false });
      
      if (!error && data) setAccounts(data);
      setLoading(false);
    }
    fetchAccounts();
  }, []);

  const handleConnect = async (platformId: string) => {
    // This would normally trigger the OAuth flow. 
    // For YouTube, we know the existing path is /api/auth/youtube
    if (platformId === "youtube") {
      window.location.href = "/api/auth/youtube";
      return;
    }
    
    alert(`Integration for ${platformId} is coming soon!`);
  };

  return (
    <div className="flex min-h-screen bg-[#F5F4EF]">
      <Sidebar />
      <main className="flex-1 ml-56 p-8">
        <div className="max-w-4xl mx-auto">
          <div className="mb-8">
            <h1 className="font-display font-bold text-[#2D2A26] text-2xl tracking-tight">Social Media</h1>
            <p className="text-[#8A8778] text-sm mt-1">Connect your accounts to publish videos automatically across all platforms.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Connection Cards */}
            <div className="space-y-4">
              <h2 className="text-[#2D2A26] text-sm font-medium px-1">Connect New Account</h2>
              <div className="grid grid-cols-1 gap-3">
                {SOCIAL_PLATFORMS.map((platform) => {
                  const isConnected = accounts.some(acc => acc.platform === platform.id);
                  return (
                    <div 
                      key={platform.id} 
                      className={`flex items-center justify-between p-4 rounded-2xl border transition-all ${
                        isConnected 
                        ? "bg-[#EDEBE3] border-[#DEDBCF] opacity-60" 
                        : "bg-[#FFFFFF] border-[#DEDBCF] hover:border-[#C9C6B8] hover:bg-[#FFFFFF]"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${platform.bgColor}`}>
                          <platform.icon size={20} className={platform.color} />
                        </div>
                        <span className="text-sm font-medium text-[#2D2A26]">{platform.name}</span>
                      </div>
                      
                      {isConnected ? (
                        <div className="flex items-center gap-1.5 text-[10px] font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md">
                          <CheckCircle2 size={10} /> Connected
                        </div>
                      ) : (
                        <button 
                          onClick={() => handleConnect(platform.id)}
                          className="text-xs font-medium text-[#BD5B39] hover:text-[#D97757] transition-colors"
                        >
                          Connect Account
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Managed Accounts */}
            <div className="space-y-4">
              <h2 className="text-[#2D2A26] text-sm font-medium px-1">Linked Accounts</h2>
              {accounts.length === 0 ? (
                <div className="bg-[#FFFFFF] border border-[#DEDBCF] border-dashed rounded-2xl p-8 text-center">
                  <Link2 size={32} className="mx-auto text-[#DEDBCF] mb-3" />
                  <p className="text-xs text-[#8A8778]">No accounts linked yet. Connect your first platform to start publishing.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {accounts.map((acc) => (
                    <div key={acc.id} className="bg-[#FFFFFF] border border-[#DEDBCF] rounded-2xl p-4 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        {(() => {
                          const p = SOCIAL_PLATFORMS.find(x => x.id === acc.platform);
                          return p ? <p.icon size={18} className={p.color} /> : null;
                        })()}
                        <div>
                          <p className="text-sm font-medium text-[#2D2A26]">{acc.account_name || acc.platform}</p>
                          <p className="text-[10px] text-[#A6A395] font-mono">{acc.id}</p>
                        </div>
                      </div>
                      <button className="text-xs text-red-400 hover:text-red-300 transition-colors">Disconnect</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

