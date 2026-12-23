import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'NepGPT — Your AI assistant',
  description: 'A helpful AI assistant for Nepali, English, coding and more.',
  manifest: '/manifest.webmanifest',
  applicationName: 'NepGPT',
  appleWebApp: {
    capable: true,
    title: 'NepGPT',
    statusBarStyle: 'black-translucent',
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
