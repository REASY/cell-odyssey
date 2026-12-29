import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  workers: 1,
  webServer: {
    command: 'npm run serve',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
  },
  use: {
    baseURL: 'http://127.0.0.1:4173',
    ...(process.env.WEBGPU
      ? {
          launchOptions: {
            args: [
              '--use-angle=vulkan',
              '--enable-features=Vulkan',
              '--disable-vulkan-surface',
              '--enable-gpu',
            ],
            channel: 'chrome',
          },
        }
      : {}),
  },
  projects: ['chromium', 'webkit', 'firefox'].map((browserName) => ({
    name: browserName,
    use: { browserName },
  })),
});
