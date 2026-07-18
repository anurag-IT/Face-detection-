import type { Metadata, Viewport } from 'next';
import './globals.css';
import { RegisterServiceWorker } from './register-sw';

export const metadata: Metadata = {
  title: 'SENTINEL',
  description: 'Facial-recognition watchlist operations console (demo).',
  manifest: '/manifest.json',
  applicationName: 'SENTINEL',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'SENTINEL',
  },
};

export const viewport: Viewport = {
  themeColor: '#070a0f',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <RegisterServiceWorker />
        {children}
      </body>
    </html>
  );
}
