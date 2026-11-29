import type { NextConfig } from "next";

const config: NextConfig = {
  // better-sqlite3 is a native module: load it from node_modules at runtime, don't bundle it.
  serverExternalPackages: ["better-sqlite3"],
  // Local-only app: no telemetry-style extras.
  poweredByHeader: false,
};

export default config;
