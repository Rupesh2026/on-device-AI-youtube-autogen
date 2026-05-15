import type { Metadata } from 'next';
import { Syne, DM_Sans } from 'next/font/google';
import './globals.css';

const syne = Syne({
  subsets: ['latin'],
  weight: ['400', '600', '700', '800'],
  variable: '--font-syne',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-dm-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ReelForge — Local AI Video Studio',
  description: 'Automate viral Shorts and Reels with local Gemma AI. No cloud fees, total privacy.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${syne.variable} ${dmSans.variable}`}>
      {/* Critical styles inline — guarantees dark theme even if PostCSS/Tailwind CSS fails to load */}
      <head>
        <style>{`
          *,*::before,*::after{box-sizing:border-box}
          html{background:#0B0B0B}
          body{background:#0B0B0B;color:#F0EDE8;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
          a{color:inherit;text-decoration:none}
          ::selection{background:rgba(245,158,11,0.25);color:#F0EDE8}
        `}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
