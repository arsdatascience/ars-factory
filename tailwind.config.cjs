/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./src/ui.ts", "./src/theme.ts", "./src/views/**/*.ts"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', '"Inter Fallback"', "ui-sans-serif", "system-ui", "-apple-system", "sans-serif"],
        mono: ['"JetBrains Mono"', '"JetBrains Mono Fallback"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"]
      },
      colors: {
        background: "rgb(var(--rgb-background) / <alpha-value>)",
        foreground: "rgb(var(--rgb-foreground) / <alpha-value>)",
        card: {
          DEFAULT: "rgb(var(--rgb-card) / <alpha-value>)",
          foreground: "rgb(var(--rgb-card-foreground) / <alpha-value>)"
        },
        muted: {
          DEFAULT: "rgb(var(--rgb-muted) / <alpha-value>)",
          foreground: "rgb(var(--rgb-muted-foreground) / <alpha-value>)"
        },
        border: "rgb(var(--rgb-border) / <alpha-value>)",
        clinical: {
          500: "rgb(var(--rgb-clinical-500) / <alpha-value>)",
          600: "rgb(var(--rgb-clinical-600) / <alpha-value>)",
          btn: "rgb(var(--rgb-clinical-btn) / <alpha-value>)",
          "btn-hover": "rgb(var(--rgb-clinical-btn-hover) / <alpha-value>)"
        },
        insight: {
          navy: "rgb(var(--rgb-insight-navy) / <alpha-value>)"
        },
        status: {
          success: "rgb(var(--rgb-status-success) / <alpha-value>)",
          warning: "rgb(var(--rgb-status-warning) / <alpha-value>)",
          danger: "rgb(var(--rgb-status-danger) / <alpha-value>)"
        }
      }
    }
  },
  plugins: []
};
