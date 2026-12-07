import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    /*
     * One modular type scale (base 15px, restrained heading steps) for the whole app. Every size in the
     * UI is one of these steps; do not use arbitrary text-[Npx] values.
     */
    fontSize: {
      "2xs": ["0.6875rem", { lineHeight: "1.45" }], // 11px  captions, badges, meta
      xs: ["0.75rem", { lineHeight: "1.5" }], // 12px  secondary UI text
      sm: ["0.8125rem", { lineHeight: "1.6" }], // 13px  default UI text
      base: ["0.9375rem", { lineHeight: "1.65" }], // 15px  reading text
      lg: ["1.125rem", { lineHeight: "1.55" }], // 18px  lead paragraphs
      xl: ["1.1875rem", { lineHeight: "1.4" }], // 19px  small headings
      "2xl": ["1.3125rem", { lineHeight: "1.3" }], // 21px  card titles
      "3xl": ["1.625rem", { lineHeight: "1.25" }], // 26px  section titles
      "4xl": ["2rem", { lineHeight: "1.18" }], // 32px  page titles
      "5xl": ["2.5rem", { lineHeight: "1.12" }], // 40px
      "6xl": ["3rem", { lineHeight: "1.1" }], // 48px
      "7xl": ["3.75rem", { lineHeight: "1.06" }], // 60px  hero
      "8xl": ["4.5rem", { lineHeight: "1.04" }], // 72px  poster
      "9xl": ["6rem", { lineHeight: "1.02" }], // 96px  poster max
    },
    letterSpacing: {
      tighter: "-0.03em",
      tight: "-0.015em",
      normal: "0",
      label: "0.08em", // uppercase labels only
      wide: "0.08em",
      wider: "0.08em",
      widest: "0.12em",
    },
    extend: {
      fontFamily: {
        sans: ["var(--font-text)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
        mono: ["var(--font-text)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
        // `serif` and `poster` are the display roles; both use the condensed display mono.
        serif: ["var(--font-display)", "ui-monospace", "Menlo", "monospace"],
        poster: ["var(--font-display)", "ui-monospace", "Menlo", "monospace"],
      },
      colors: {
        ember: {
          DEFAULT: "hsl(var(--ember))",
          50: "#fdf2ef",
          100: "#fadfd8",
          200: "#f4bcae",
          300: "#ec917c",
          400: "#e3664e",
          500: "#d6432c",
          600: "#bb3220",
          700: "#9a281b",
          800: "#7a2219",
          900: "#5f1d16",
          950: "#340c08",
        },
        tide: {
          DEFAULT: "hsl(var(--tide))",
          50: "#eef2fb",
          100: "#d9e1f6",
          200: "#b4c3ec",
          300: "#879edf",
          400: "#5c78cf",
          500: "#3a56b8",
          600: "#2a429c",
          700: "#22357f",
          800: "#1d2d66",
          900: "#182551",
          950: "#0e1530",
        },
        paper: "hsl(var(--paper))",
        ink: "hsl(var(--ink))",
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          border: "hsl(var(--sidebar-border))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
        },
      },
      letterSpacing: {
        caption: "0.22em",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [],
};

export default config;
