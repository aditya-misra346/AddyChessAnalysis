import type { Metadata, Viewport } from "next";
import { SiteFooter } from "@/components/SiteFooter";
import "./globals.css";

const SITE_TITLE = "AddyChessAnalysis — AddyIntelligence Chess Engine & Game Review";
const SITE_DESCRIPTION =
  "Free local chess analysis board powered by AddyIntelligence with Game Review, live evaluation bar, and best-move arrows. Made by Aditya Misra.";

export const metadata: Metadata = {
  metadataBase: new URL("https://addychessanalysis.vercel.app"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: "AddyChessAnalysis",
  authors: [{ name: "Aditya Misra" }],
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "AddyChessAnalysis",
    description: SITE_DESCRIPTION,
    url: "https://addychessanalysis.vercel.app",
    siteName: "AddyChessAnalysis",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "AddyChessAnalysis",
    description: SITE_DESCRIPTION,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#161512",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased bg-[#161512] text-neutral-100 font-sans min-h-dvh flex flex-col overflow-x-hidden">
        <div className="flex-1 flex flex-col">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
