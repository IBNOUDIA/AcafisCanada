// Tests de bout en bout (Playwright) : le site compilé tourne en local avec
// « vite preview », et toutes les requêtes /api sont simulées dans le test.
// Aucun appel à la vraie base ni à Resend : aucun courriel n'est envoyé.
//
// En local : npm run test:e2e (navigateur Chromium de Playwright), ou
// PW_CHANNEL=msedge npm run test:e2e pour utiliser Edge déjà installé.
import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

export default defineConfig({
  testDir: "e2e",
  testMatch: /.*\.e2e\.ts$/,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    locale: "fr-CA",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL || undefined },
    },
  ],
  webServer: {
    // Compilation du site seul (ni plan du site ni serveur Node) dans un dossier à part.
    command: `npx vite build --outDir e2e-dist --emptyOutDir && npx vite preview --outDir e2e-dist --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
