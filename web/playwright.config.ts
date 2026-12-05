import { defineConfig, devices } from '@playwright/test';

// End-to-end tests against a running local Supabase (`npx supabase start`) and the dev server.
// Files are *.e2e.ts so Vitest (which takes *.test.ts / *.spec.ts) never picks them up.
// Vite allows one dev server per project, so locally this reuses the one you already run.
const PORT = Number(process.env.E2E_PORT ?? 5173); // E2E_PORT: a second copy of the app can run its tests beside one already running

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
		// Frame-timing asserts (no long task over 50 ms): run last and alone (locally) or on a runner of its own (CI), so parallel workers can't eat their CPU.
		{
			name: 'perf',
			// no trace here: its DOM snapshot around each step lays the whole page out, a frame drop the tests would measure
			use: { ...devices['Desktop Chrome'], trace: 'off' },
			testMatch: 'perf.e2e.ts',
			// In CI perf is its own job instead: Playwright keeps a project and its dependencies in one shard.
			dependencies: process.env.CI ? [] : ['desktop', 'phone'],
			fullyParallel: false
		}
	],
	webServer: {
		command: `npm run dev -- --port ${PORT} --strictPort`,
		url: `http://localhost:${PORT}`,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000
	}
});
