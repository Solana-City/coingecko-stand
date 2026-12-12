import type { NextConfig } from "next";

const config: NextConfig = {
  // Phaser owns a WebGL context: mounting it twice in dev only makes noise.
  reactStrictMode: false,
};

export default config;
