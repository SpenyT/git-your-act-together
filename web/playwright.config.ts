import { defineConfig, devices } from '@playwright/test';

// End-to-end tests against a running local Supabase (`npx supabase start`) and the dev server.
// Files are *.e2e.ts so Vitest (which takes *.test.ts / *.spec.ts) never picks them up.
// Vite allows one dev server per project, so locally this reuses the one you already run.
const PORT = 5173;

export default defineConfig({
	testDir: 'e2e',
	testMatch: '*.e2e.ts',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	// Every core in CI (Playwright's default is half): each test signs up its own user, so they don't collide.
	workers: process.env.CI ? '100%' : undefined,
	reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: `http://localhost:${PORT}`,
		trace: 'retain-on-failure'
	},
	projects: [
		{ name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: 'perf.e2e.ts' },
		{ name: 'phone', use: { ...devices['Pixel 7'] }, grep: /@phone/ },
		// Frame-timing asserts (no long task over 50 ms): run last and alone, so parallel workers can't eat their CPU.
		{
			name: 'perf',
			use: { ...devices['Desktop Chrome'] },
			testMatch: 'perf.e2e.ts',
			dependencies: ['desktop', 'phone'],
			fullyParallel: false
		}
	],
	webServer: {
		// CI tests the built site (the CI job builds it first): no on-demand compiling, so pages load
		// faster and workers compete less for the CPU. Locally, the dev server is still what you run.
		command: `npm run ${process.env.CI ? 'preview' : 'dev'} -- --port ${PORT} --strictPort`,
		url: `http://localhost:${PORT}`,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000
	}
});
