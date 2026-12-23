import type { Config } from "tailwindcss"
import animate from "tailwindcss-animate"

/** Toutes les couleurs pointent vers les variables de src/styles/tokens.css. */
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: { center: true, padding: "1.5rem" },
    // Lato n'existe qu'en 400 / 700 / 900 : on évite toute graisse synthétique.
    fontWeight: { normal: "400", bold: "700", black: "900" },
    fontFamily: {
      sans: ["Lato", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      mono: ["Monaspace Argon", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
    },
    fontSize: {
      xs: ["0.75rem", { lineHeight: "1rem" }],
      sm: ["0.8125rem", { lineHeight: "1.25rem" }],
      base: ["0.875rem", { lineHeight: "1.375rem" }],
      md: ["1rem", { lineHeight: "1.5rem" }],
      lg: ["1.125rem", { lineHeight: "1.625rem" }],
      xl: ["1.375rem", { lineHeight: "1.75rem" }],
      "2xl": ["1.75rem", { lineHeight: "2.125rem" }],
      "3xl": ["2.25rem", { lineHeight: "2.5rem" }],
      "4xl": ["3rem", { lineHeight: "3.125rem" }],
      "5xl": ["3.75rem", { lineHeight: "3.75rem" }],
    },
    extend: {
      colors: {
        background: v("background"),
        surface: v("surface"),
        muted: { DEFAULT: v("muted"), foreground: v("muted-foreground") },
        foreground: v("foreground"),
        subtle: v("subtle-foreground"),
        border: v("border"),
        "border-strong": v("border-strong"),
        input: v("border-strong"),
        ring: v("ring"),
        primary: { DEFAULT: v("primary"), hover: v("primary-hover"), foreground: v("primary-foreground") },
        brand: { DEFAULT: v("brand"), gold: v("brand-gold"), field: v("brand-field"), "field-foreground": v("brand-field-foreground") },
        popover: { DEFAULT: v("popover"), foreground: v("foreground") },
        success: { DEFAULT: v("success"), fill: v("success-fill"), soft: v("success-soft") },
        warning: { DEFAULT: v("warning"), fill: v("warning-fill"), soft: v("warning-soft") },
        danger: { DEFAULT: v("danger"), fill: v("danger-fill"), soft: v("danger-soft") },
        neutral: { DEFAULT: v("muted-foreground"), fill: v("neutral-fill"), soft: v("muted") },
      },
      borderRadius: { sm: "4px", DEFAULT: "6px", md: "8px", lg: "12px", xl: "16px" },
      boxShadow: {
        overlay: "0 1px 2px rgb(var(--shadow) / 0.06), 0 12px 32px -8px rgb(var(--shadow) / 0.22)",
        sheet: "0 0 0 1px rgb(var(--shadow) / 0.04), -16px 0 48px -16px rgb(var(--shadow) / 0.25)",
      },
      transitionTimingFunction: { out: "cubic-bezier(0.16, 1, 0.3, 1)" },
      keyframes: {
        "caret-blink": { "0%,70%,100%": { opacity: "1" }, "20%,50%": { opacity: "0" } },
        travel: { from: { strokeDashoffset: "var(--len)" }, to: { strokeDashoffset: "0" } },
      },
      animation: {
        "caret-blink": "caret-blink 1.2s ease-out infinite",
      },
    },
  },
  plugins: [animate],
} satisfies Config
