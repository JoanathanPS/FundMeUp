import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/fundmeup_test",
      RPC_URL: "http://127.0.0.1:8555",
      CHAIN_ID: "31337",
      SYNC_INTERVAL_MS: "0",
      DEMO_ACTIONS_PER_HOUR: "1000",
      SESSION_SECRET: "test-secret-test-secret",
      ANTHROPIC_API_KEY: "",
    },
  },
});
