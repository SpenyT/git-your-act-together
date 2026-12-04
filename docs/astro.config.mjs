import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

export default defineConfig({
	site: 'https://docs.gityouracttogether.com',
	// the theme bubble and the cookie helpers are shared with the app: web/src/lib
	vite: { server: { fs: { allow: ['..'] } } },
	integrations: [
		starlight({
			title: 'Git Your Act Together',
			logo: { src: './src/assets/logo.svg', alt: '' },
			favicon: '/favicon.svg',
			defaultLocale: 'root',
			locales: {
				root: { label: 'English', lang: 'en' },
				fr: { label: 'Français', lang: 'fr' }
			},
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/SpenyT/git-your-act-together' }],
			editLink: { baseUrl: 'https://github.com/SpenyT/git-your-act-together/edit/dev/docs/' },
			customCss: ['./src/styles/custom.css'],
			components: {
				Sidebar: './src/components/Sidebar.astro',
				ThemeProvider: './src/components/ThemeProvider.astro',
				ThemeSelect: './src/components/Empty.astro',
				LanguageSelect: './src/components/Empty.astro'
			},
			sidebar: [
				{
					label: 'Get started',
					translations: { fr: 'Démarrer' },
					items: ['get-started/what-it-is', 'get-started/sign-in', 'get-started/first-course', 'get-started/availability']
				},
				{
					label: 'Guides',
					translations: { fr: 'Guides' },
					items: [
						'guides/today',
						'guides/plan',
						'guides/board',
						'guides/timer',
						'guides/calendar',
						'guides/layout',
						'guides/settings',
						'guides/encryption',
						'guides/privacy'
					]
				},
				{
					label: 'AI assistants',
					translations: { fr: 'Assistants IA' },
					items: ['assistants/connect', 'assistants/tools']
				},
				'faq',
				'changelog'
			]
		})
	]
});
