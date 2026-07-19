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
    <aside className="fixed inset-y-0 left-0 w-56 bg-[#F5F4EF] border-r border-[#DEDBCF] flex flex-col z-40">
      <div className="px-5 py-5 border-b border-[#DEDBCF] flex items-center gap-3 flex-shrink-0">
        <div className="w-8 h-8 bg-[#BD5B39] rounded-lg flex items-center justify-center font-display font-bold text-[#F5F4EF] text-sm tracking-tight">
          RF
        </div>
        <span className="font-display font-bold text-[#2D2A26] text-sm tracking-tight">ReelForge</span>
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
                  ? "bg-[#FBEEE6] text-[#BD5B39]"
                  : "text-[#8A8778] hover:text-[#2D2A26] hover:bg-[#FFFFFF]"
              }`}
            >
              <Icon size={16} />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-[#DEDBCF] space-y-0.5 flex-shrink-0">
        <Link
          href="/settings"
          className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
            pathname.startsWith("/settings")
              ? "bg-[#FBEEE6] text-[#BD5B39]"
              : "text-[#8A8778] hover:text-[#2D2A26] hover:bg-[#FFFFFF]"
          }`}
        >
          <Settings size={16} /> Settings
        </Link>
        <Link
          href="#"
          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-[#8A8778] hover:text-[#2D2A26] hover:bg-[#FFFFFF] transition-colors"
        >
          <HelpCircle size={16} /> Help
        </Link>
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-[#8A8778] hover:text-red-400 hover:bg-red-500/10 transition-colors"
        >
          <LogOut size={16} /> Sign out
        </button>
      </div>
    </aside>
  );
}

