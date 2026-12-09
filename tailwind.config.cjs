/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        card: "var(--card)",
        border: "var(--border)",
        primary: "var(--primary)",
        secondary: "var(--secondary)",
        "secondary-foreground": "var(--secondary-foreground)",
        "status-warn": "#fff4d6",
        "status-warn-foreground": "#9a6700"
      }
    }
  },
  plugins: []
};