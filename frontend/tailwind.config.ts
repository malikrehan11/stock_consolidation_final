import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        bg: "#000000",
        panel: "#0a0a0a",
        border: "#1f1f1f",
        up: "#22c55e",
        down: "#ef4444",
        muted: "#71717a",
      },
    },
  },
  plugins: [],
} satisfies Config;