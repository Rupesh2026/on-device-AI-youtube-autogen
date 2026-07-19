import type { Metadata } from 'next';
import { Fraunces, DM_Sans } from 'next/font/google';
import './globals.css';

// Fraunces — warm, slightly editorial serif for display headings (Claude-esque
// warmth), replacing the geometric Syne. DM Sans stays for everything else —
// already a clean, humanist sans, no reason to change it.
const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-display',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ReelForge — Local AI Video Studio',
  description: 'Automate viral Shorts and Reels with local Gemma AI. No cloud fees, total privacy.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${dmSans.variable}`}>
      {/* Critical styles inline — guarantees the theme even if PostCSS/Tailwind CSS fails to load.
          Keep this in sync with globals.css's palette; never remove (see feedback_css_stability memory). */}
      <head>
        <style>{`
          *,*::before,*::after{box-sizing:border-box}
          html{background:#F5F4EF}
          body{background:#F5F4EF;color:#2D2A26;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
          a{color:inherit;text-decoration:none}
          ::selection{background:rgba(189,91,57,0.2);color:#2D2A26}
        `}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
