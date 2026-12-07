import type { Metadata } from "next";
import { JetBrains_Mono, Martian_Mono } from "next/font/google";
import "./globals.css";

/** Text face: body copy, UI chrome, labels, and code. */
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-text",
  style: ["normal", "italic"],
  subsets: ["latin"],
});

/** Display face: headings and poster titles, set condensed via the width axis. */
const martianMono = Martian_Mono({
  variable: "--font-display",
  axes: ["wdth"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "sparkweb — Small prompts, vast software",
  description: "Describe an application in plain words and receive working software.",
};

const antiFlashScript = `(function() {
  try {
    var theme = localStorage.getItem('sparkweb:theme') || 'dark';
    var isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {
    document.documentElement.classList.add('dark');
  }
})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className="dark">
      <head>
        <script>{antiFlashScript}</script>
      </head>
      <body
        className={`${jetbrainsMono.variable} ${martianMono.variable} min-h-screen bg-background font-sans antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
