import { defineConfig, devices } from "@playwright/test";

const port = 3100;
const baseURL = `http://localhost:${port}`;
const isCI = Boolean(process.env.CI);
const startServer = `npm run start -- --port ${port}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    { name: "Desktop Chrome", use: { ...devices["Desktop Chrome"] } },
    { name: "Pixel 7", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // CI builds in its own step, so the tests only start the server there.
    command: isCI ? startServer : `npm run build && ${startServer}`,
    url: baseURL,
    reuseExistingServer: !isCI,
    timeout: 180_000,
    env: { AI_PROVIDER: "fake" },
  },
});
