/** @type {import('tailwindcss').Config} */
const config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "var(--np-canvas)",
        surface: "var(--np-surface)",
        "surface-elevated": "var(--np-surface-elevated)",
        border: "var(--np-border)",
        ink: "var(--np-ink)",
        "ink-muted": "var(--np-ink-muted)",
        accent: "var(--np-accent)",
        "accent-soft": "var(--np-accent-soft)",
        danger: "var(--np-danger)",
        warning: "var(--np-warning)",
        success: "var(--np-success)",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
