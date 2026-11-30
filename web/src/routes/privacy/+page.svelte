<svelte:head>
	<title>Privacy · Git your act together</title>
	<meta name="description" content="What Git your act together stores, where, and how to delete it." />
</svelte:head>

<main class="doc">
	<a class="back" href="/">← Git your act together</a>
	<h1>Privacy policy</h1>
	<p class="meta">Last updated 29 November 2026</p>

	<p>
		Git your act together is a study planner. This page explains what it stores about you, who helps run it, and how to
		delete everything. In short: it keeps only what it needs to plan your studying, it never sells or shares your data
		for advertising, and you can delete your account at any time.
	</p>

	<h2>What we store</h2>
	<ul>
		<li><b>Your account:</b> your email address. If you sign in with Google, also the name and profile picture Google shares.</li>
		<li>
			<b>What you add:</b> courses, deadlines and their notes, the time you've studied, your weekly hours and days off,
			sessions you've moved, and your study timer settings.
		</li>
		<li>
			<b>Imported calendars and class schedules:</b> only the number of busy minutes on each day, the calendar's name, and
			(for a subscription) its address, stored encrypted. Event titles, times, places and details are never stored.
		</li>
		<li>
			<b>A security log:</b> when an account is created or deleted, and when a calendar is added or removed. Each entry
			names the account only by a one-way code, never your email or account ID. Entries are deleted after 90 days.
		</li>
	</ul>
	<p>
		Syllabus and class schedule imports work through an AI chat of your choice (such as ChatGPT or Claude). You share
		your syllabus or timetable with that service yourself, under its own privacy terms. This app only receives the reply
		you paste back, and only saves what you choose to add.
	</p>

	<h2>Google Calendar</h2>
	<p>
		If you choose <b>Connect Google Calendar</b>, Google asks you to let this app see two things: when you're busy in
		your calendars (not what the events are), and the names of your calendars. The app saves each calendar's name and
		its busy minutes per day, the same as for any imported calendar. It never sees or stores event titles, descriptions,
		guests or places.
	</p>
	<p>
		To keep your busy time up to date, the app stores the access Google grants, encrypted, so only the app's server can
		use it. It's used for nothing else. Removing your last Google calendar in the app, or deleting your account, hands
		the access back to Google. You can also remove it yourself any time in your Google Account, under
		<b>Security → Your connections to third-party apps</b>.
	</p>
	<p>
		Git your act together's use and transfer of information received from Google APIs adheres to the
		<a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>,
		including the Limited Use requirements.
	</p>

	<h2>What we don't do</h2>
	<ul>
		<li>No advertising, no selling or renting of your data.</li>
		<li>
			No tracking cookies. Page visits are counted with Cloudflare Web Analytics, which uses no cookies and doesn't
			identify you. Your browser keeps your sign-in and your light/dark choice, and nothing else.
		</li>
		<li>Error logs record what failed and when, never who you are, your email, or your calendar addresses.</li>
		<li>Your data is only visible to you. The database enforces that each account can read and change only its own rows.</li>
	</ul>

	<h2>Who helps run it</h2>
	<ul>
		<li><b>Supabase</b> stores the data and handles sign-in. The database is in Canada (Montréal region).</li>
		<li>
			<b>Cloudflare</b> serves the website. Like any web host, it handles your IP address and request details to deliver
			pages. On the sign-in page, Cloudflare Turnstile checks that you're a person, so no one can send sign-in emails in
			bulk.
		</li>
		<li><b>Resend</b> sends sign-in emails, so it receives your email address when you ask for a link.</li>
		<li>
			<b>Google</b> handles sign-in if you choose "Continue with Google", and provides your busy times if you connect
			Google Calendar.
		</li>
	</ul>

	<h2>Keeping and deleting your data</h2>
	<p>
		Your data stays until you delete it. To delete your account and everything in it, go to
		<b>Settings → Delete account</b>. It is removed from the database immediately; any copy in the hosting provider's
		backups expires on its own schedule. The security log keeps its coded entries until they expire after 90 days. You can also delete single courses, items, calendars and study time at any time.
	</p>

	<h2>Your rights</h2>
	<p>
		You can see and correct your data in the app, and delete it as above. For anything else, such as a copy of your data
		or a question about this policy, email <a href="mailto:privacy@gityouracttogether.com">privacy@gityouracttogether.com</a>.
	</p>

	<h2>Changes</h2>
	<p>If this policy changes, the date at the top changes with it. Significant changes will be announced in the app.</p>
	<p>See also the <a href="/terms">terms of service</a>.</p>
</main>

<style>
	.doc {
		max-width: 680px;
		margin: 0 auto;
		padding: 32px 20px 64px;
		line-height: 1.6;
	}
	.back {
		color: var(--muted);
		font-size: 13.5px;
		text-decoration: none;
	}
	.back:hover {
		color: var(--text);
	}
	h1 {
		margin: 20px 0 4px;
		font-size: 28px;
		font-weight: 600;
		letter-spacing: -0.025em;
	}
	.meta {
		margin: 0 0 24px;
		color: var(--muted);
		font-size: 13.5px;
	}
	h2 {
		margin: 32px 0 8px;
		font-size: 17px;
		font-weight: 600;
	}
	p,
	li {
		color: var(--text);
		max-width: 68ch;
	}
	ul {
		padding-left: 20px;
	}
	li + li {
		margin-top: 6px;
	}
	a {
		color: var(--accent-text);
	}
</style>
