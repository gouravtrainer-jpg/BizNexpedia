import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          50: "#EEF2F7",
          100: "#D6E0EC",
          200: "#ADC1D9",
          300: "#7E9EC2",
          400: "#4F78A8",
          500: "#285385",
          600: "#173A63",
          700: "#0F294A",
          800: "#0B1F3A",
          900: "#071426",
        },
        royal: {
          50: "#EFF4FF",
          100: "#DBE7FE",
          200: "#BFD4FE",
          300: "#93B7FD",
          400: "#6091FA",
          500: "#3B6EF6",
          600: "#1D4ED8",
          700: "#173EB5",
          800: "#163494",
          900: "#162E75",
        },
        gold: {
          50: "#FBF8EB",
          100: "#F5ECCD",
          200: "#EAD89A",
          300: "#DEC062",
          400: "#D2AB39",
          500: "#C59B27",
          600: "#A67C1B",
          700: "#845E18",
          800: "#6D4C1B",
          900: "#5C401B",
        },
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        serif: ["'Source Serif 4'", "Georgia", "Cambria", "'Times New Roman'", "serif"],
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
