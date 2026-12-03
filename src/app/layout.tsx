import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { THEME_INIT_SCRIPT } from '@/lib/theme/theme-config'
import './globals.css'

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'Thennakoon Tours Management System',
  description:
    'Internal management system for Thennakoon Tours (Pvt) Ltd — managing bookings, fleet, quotations, invoices, customers, and operations.',
  keywords: ['Thennakoon Tours', 'Management System', 'Tours', 'Fleet Management', 'Booking System'],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground">{children}</body>
    </html>
  )
}
