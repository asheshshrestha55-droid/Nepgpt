import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'NepGPT — Your AI assistant', description: 'A helpful AI assistant for everyone.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
