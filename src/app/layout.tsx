import type { Metadata, Viewport } from "next";
import { SiteFooter } from "@/components/SiteFooter";
import "./globals.css";

export const metadata: Metadata = {
  title: "AddyChessAnalysis — Local Stockfish 19 Chess Engine & Game Review",
  description:
    "AddyChessAnalysis: free local Stockfish 19 multi-threaded WASM chess analysis board with WDL eval bar, MultiPV arrows, and Chess.com-style Game Review. Made by Aditya Misra.",
  manifest: "/manifest.webmanifest",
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
