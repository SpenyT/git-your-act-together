<!-- English original. Translations live beside it (privacy.fr.svelte); keep them in step. -->
<h1>Privacy policy</h1>
<p class="meta">Last updated 3 December 2026</p>

<p>
	Git your act together is a planner for deadlines and time, for students and for anyone else with work to plan. This page explains what it stores about you, who helps run it, and how to
	delete everything. In short: it keeps only what it needs to plan your work, it never sells or shares your data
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
	If you choose <b>Connect Google Calendar</b>, Google asks you to let this app see two things: when you're busy in your
	calendars (not what the events are), and the names of your calendars. The app saves each calendar's name and its busy
	minutes per day, the same as for any imported calendar. It never sees or stores event titles, descriptions, guests or
	places.
</p>
<p>
	To keep your busy time up to date, the app stores the access Google grants, encrypted, so only the app's server can use
	it. It's used for nothing else. Removing your last Google calendar in the app, or deleting your account, hands the
	access back to Google. You can also remove it yourself any time in your Google Account, under
	<b>Security → Your connections to third-party apps</b>.
</p>
<p>
	Git your act together's use and transfer of information received from Google APIs adheres to the
	<a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>,
	including the Limited Use requirements.
</p>

<h2>Encryption (optional)</h2>
<p>
	Your data is already protected: it travels over HTTPS and is stored behind access rules that let only your account read
	it. For people who want more, there is an extra layer. When you first sign in, you can choose to add a passphrase. If you
	do, your course codes and names, item titles and notes, lane and calendar names, and change-log messages are encrypted on
	your device before they are saved, so the database host and the people who run this app can't read them. Anyone can turn
	it on or off at any time in <b>Settings → Encryption</b>.
</p>
<p>
	Dates, hours, colours, difficulty and busy minutes are not encrypted, because planning needs them. Calendar
	subscription addresses and Google Calendar access are stored encrypted with a key held by the app's server, not by you,
	because the server has to use them to fetch your calendar.
</p>
<p>
	When you turn it on you get a recovery key. If you lose both your passphrase and your recovery key, your encrypted data
	can't be recovered by anyone, including us. You can then delete it and start over, and your account stays.
</p>

<p>
	One exception, and only if you choose it: you can connect an AI assistant (such as Claude) to your account in
	<b>Settings → Connected assistants</b>. It can then read your plan and, when you ask it to, change your items,
	availability and settings. If you use encryption, the approval screen asks whether to share a copy of your key with that
	assistant. If you do, the app's server holds that copy, sealed with a secret key, for as long as the connection lasts, and
	uses it only to read and write your text on the assistant's behalf. Disconnecting the assistant, turning encryption off or
	resetting it deletes the copy. It can't undo what the assistant has already read.
</p>

<h2>What we don't do</h2>
<ul>
	<li>No advertising, no selling or renting of your data.</li>
	<li>
		No tracking cookies. Page visits are counted with Cloudflare Web Analytics, which uses no cookies and doesn't
		identify you. Your browser keeps your sign-in, your light/dark choice and your language, and nothing else.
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
		<b>Google</b> handles sign-in if you choose "Continue with Google", and provides your busy times if you connect Google
		Calendar.
	</li>
	<li>
		<b>YouTube and Spotify</b> serve the music players, only if you paste a music link on the timer page. Their players
		load from their servers, which then see your IP address, under <a href="https://www.youtube.com/t/terms" rel="noopener noreferrer">YouTube's Terms of Service</a>, the
		<a href="https://policies.google.com/privacy" rel="noopener noreferrer">Google Privacy Policy</a> and Spotify's terms. The link itself stays on your device (the song for the timer's
		ringer is saved with your timer settings). If you choose <b>Connect YouTube</b>, Google asks you to allow read-only access to your YouTube
		account. Your browser reads your playlist names from YouTube to show you the list; nothing from it reaches our servers or is saved,
		and you can remove the access at any time at <a href="https://myaccount.google.com/permissions" rel="noopener noreferrer">myaccount.google.com/permissions</a>.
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
	You can see and correct your data in the app, delete it as above, and download a copy of everything your account holds
	at any time from <b>Settings → Your data</b>. The copy is a JSON file; it is decrypted on your device, so it is
	readable even if you use encryption, and anyone who has the file can read it. For anything else, such as a question
	about this policy, email <a href="mailto:privacy@gityouracttogether.com">privacy@gityouracttogether.com</a>. We answer
	within 30 days.
</p>
<p>
	If you are not satisfied with our answer, you can complain to the
	<a href="https://www.cai.gouv.qc.ca">Commission d'accès à l'information du Québec</a> or to the
	<a href="https://www.priv.gc.ca">Office of the Privacy Commissioner of Canada</a>.
</p>

<h2>Who is responsible</h2>
<p>
	The person in charge of the protection of personal information is the operator of Git your act together, reachable at
	<a href="mailto:privacy@gityouracttogether.com">privacy@gityouracttogether.com</a>. Please report security problems to
	the same address; our <a href="/.well-known/security.txt">security.txt</a> says how.
</p>

<h2>Changes</h2>
<p>If this policy changes, the date at the top changes with it. Significant changes will be announced in the app.</p>
<p>See also the <a href="/terms">terms of service</a>.</p>
