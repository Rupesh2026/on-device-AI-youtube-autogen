'use client';

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  LayoutDashboard, CalendarDays, FileText, Mic, Film,
  Upload, BarChart2, Settings, HelpCircle, LogOut,
  Share2,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { href: "/roadmap",   icon: CalendarDays,    label: "Roadmap"   },
  { href: "/scripts",   icon: FileText,         label: "Scripts"   },
  { href: "/voice-clone", icon: Mic,             label: "Voice"     },
  { href: "/videos",    icon: Film,             label: "Videos"    },
  { href: "/publish",   icon: Upload,           label: "Publish"   },
  { href: "/analytics", icon: BarChart2,        label: "Analytics" },
  { href: "/social-media", icon: Share2,        label: "Social Media" },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/auth/signin");
  }

  return (
    <aside className="fixed inset-y-0 left-0 w-56 bg-[#111111] border-r border-[#222] flex flex-col z-40">
      <div className="px-5 py-5 border-b border-[#222] flex items-center gap-3 flex-shrink-0">
        <div className="w-8 h-8 bg-[#F59E0B] rounded-lg flex items-center justify-center font-display font-bold text-[#0B0B0B] text-sm tracking-tight">
          RF
        </div>
        <span className="font-display font-bold text-[#F0EDE8] text-sm tracking-tight">ReelForge</span>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map(({ href, icon: Icon, label }) => {
          const active = href !== "#" && pathname.startsWith(href);
          return (
            <Link
              key={label}
              href={href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? "bg-[#1C1810] text-[#F59E0B]"
                  : "text-[#888880] hover:text-[#F0EDE8] hover:bg-[#1A1A1A]"
              }`}
            >
              <Icon size={16} />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-[#222] space-y-0.5 flex-shrink-0">
        <Link
          href="/settings"
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
            pathname.startsWith("/settings")
              ? "bg-[#1C1810] text-[#F59E0B]"
              : "text-[#888880] hover:text-[#F0EDE8] hover:bg-[#1A1A1A]"
          }`}
        >
          <Settings size={16} /> Settings
        </Link>
        <Link
          href="#"
          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-[#888880] hover:text-[#F0EDE8] hover:bg-[#1A1A1A] transition-colors"
        >
          <HelpCircle size={16} /> Help
        </Link>
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-[#888880] hover:text-red-400 hover:bg-red-500/10 transition-colors"
        >
          <LogOut size={16} /> Sign out
        </button>
      </div>
    </aside>
  );
}

