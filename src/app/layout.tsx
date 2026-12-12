import type { Metadata, Viewport } from "next";
import "./globals.css";
import SolanaProvider from "@/wallet/SolanaProvider";

export const metadata: Metadata = {
  title: "The CoinGecko Stand, Sol City",
  description: "Live market data inside a pixel-art building on Solana. Data by CoinGecko.",
  icons: { icon: "/assets/coingecko/mood-greed.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#12122a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><SolanaProvider>{children}</SolanaProvider></body>
    </html>
  );
}
