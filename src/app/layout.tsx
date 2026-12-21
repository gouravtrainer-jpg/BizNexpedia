import type { Metadata } from "next";
import "./globals.css";

const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://biznexpedia.com";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "BizNexpedia — Knowledge. Discovery. Professional Identity.",
    template: "%s | BizNexpedia",
  },
  description:
    "India's trusted professional knowledge encyclopedia and discovery platform for Individuals, Businesses, Brands, Organisations, and Institutions.",
  keywords: [
    "BizNexpedia",
    "India business encyclopedia",
    "professional identity India",
    "Indian companies",
    "Indian institutions",
    "verified organisations",
    "brand directory India",
  ],
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: "BizNexpedia",
    title: "BizNexpedia — Knowledge. Discovery. Professional Identity.",
    description:
      "Discover verified and editorially reviewed profiles of Individuals, Businesses, Brands, Organisations, and Institutions across India.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans text-foreground">
        {children}
      </body>
    </html>
  );
}
