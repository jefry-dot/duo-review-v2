import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ToastProvider } from '@/components/providers/ToastProvider';
import { PwaRegistrar } from '@/components/providers/PwaRegistrar';

export const metadata: Metadata = {
  title: 'Duo-Review V2 | Belajar Bahasa, TOEFL & Speaking AI',
  description:
    'Aplikasi belajar bahasa modern dengan SM-2 Spaced Repetition, 4-Step Guided Study, TOEFL ITP/iBT Command Center, Speaking Studio, dan Real-Time Voice AI Tutor.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Duo-Review',
  },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/icon-192.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#131f24',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className="dark">
      <body className="min-h-dvh bg-duo-bg text-duo-text antialiased">
        <PwaRegistrar />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
