import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AddyChessAnalysis — Local Stockfish 19 Chess Engine & Game Review",
  description:
    "AddyChessAnalysis: free local Stockfish 19 multi-threaded WASM chess analysis board with WDL eval bar, MultiPV arrows, and Chess.com-style Game Review.",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased bg-[#161512] text-neutral-100 font-sans">
        {children}
      </body>
    </html>
  );
}
