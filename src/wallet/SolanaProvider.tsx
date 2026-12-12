"use client";

import { clusterApiUrl } from "@solana/web3.js";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";

const ENDPOINT = clusterApiUrl("mainnet-beta");

/**
 * Wallets that follow the Wallet Standard (Phantom, Solflare, Backpack) register
 * themselves, so none is listed here. My Bag only reads the public address: this
 * repo never asks for a signature.
 */
export default function SolanaProvider({ children }: { children: React.ReactNode }) {
  return (
    <ConnectionProvider endpoint={ENDPOINT}>
      <WalletProvider wallets={[]} autoConnect onError={(e) => console.warn("[wallet]", e.name, e.message)}>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
