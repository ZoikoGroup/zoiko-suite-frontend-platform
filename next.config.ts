import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",

  // Allow requests from local network IPs during development.
  // Fixes "Blocked cross-origin request" warnings for HMR websocket.
  allowedDevOrigins: ["127.0.0.1", "192.168.1.3", "192.168.1.34"],

  experimental: {
    // Explicitly disable Turbopack filesystem cache.
    // Root cause: when enabled (default in Next.js 16.1+), Turbopack writes
    // RocksDB SST files into .next/dev/cache. On a full or slow disk this
    // causes "Manifest file is empty" because the SST write is aborted mid-way
    // and the manifest is left in a zero-byte / partially-written state.
    //
    // This project is now running from E:\ (241 GB free). Once confirmed
    // stable, you may safely remove this line to re-enable the cache.
    turbopackFileSystemCacheForDev: false,
  },
};

export default nextConfig;
