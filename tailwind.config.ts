import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Operations-console palette
        console: {
          bg: '#070a0f',
          panel: '#0d131c',
          border: '#1c2733',
          muted: '#5b6b7c',
        },
        signal: {
          red: '#ff2d3f',
          cyan: '#22e0ff',
          amber: '#ffb020',
          green: '#22ff9e',
        },
      },
      fontFamily: {
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        'signal-red': '0 0 0 1px rgba(255,45,63,0.4), 0 0 24px rgba(255,45,63,0.35)',
        'signal-cyan': '0 0 0 1px rgba(34,224,255,0.4), 0 0 24px rgba(34,224,255,0.25)',
      },
      keyframes: {
        scanline: {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(100%)' },
        },
        pulseAlert: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
      },
      animation: {
        scanline: 'scanline 2.4s linear infinite',
        'pulse-alert': 'pulseAlert 0.8s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
