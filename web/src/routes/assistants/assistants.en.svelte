<!-- English original. Translations live beside it (assistants.fr.svelte); keep them in step. -->
<h1>Connect an AI assistant</h1>
<p class="meta">Last updated 3 December 2026</p>

<p>
	Git your act together can connect to Claude, and to any other assistant that supports remote MCP servers, so you can talk about your plan in a chat and have the assistant change it for you. You stay in control: you
	approve each connection, and you can cut it off at any time.
</p>

<h2>What it's for</h2>
<p>
	Ask what to work on today, how the next two weeks look, or what no longer fits before its deadline. Ask it to add the deadlines from a syllabus, log the time you worked, change your weekly hours or days off, or tidy a
	project. It uses the same planner as the app, so what it tells you matches what you see.
</p>

<h2>Connect it</h2>
<ol class="steps">
	<li>In Claude, open the connector settings and add a custom connector.</li>
	<li>Paste this address: <code>https://gityouracttogether.com/mcp</code></li>
	<li>Sign in to Git your act together if asked, check the name and address on the approval screen, and choose <b>Allow</b>.</li>
	<li>Ask something, for example “What should I work on today?”</li>
</ol>
<p>Other assistants that sign in through OAuth use the same address.</p>

<h2>What it can do</h2>
<p><b>Read:</b> today's plan, the days ahead, your projects and items, and your planning settings (weekly hours, days off, study timer, the names of your imported calendars, and how your Today page is arranged).</p>
<p>
	<b>Change, when you ask:</b> add projects and items, edit or archive an item (deadline, estimate, notes, done), log time worked, set your weekly hours and one-off days off, set the study timer, rename, recolour or archive a project, and turn an
	imported calendar's busy time on or off, and rearrange, resize or hide the cards of your Today page, on desktop and on phone. After a change it tells you if anything no longer fits.
</p>
<p>
	<b>It cannot:</b> delete anything, change your account, email or encryption, read your calendar subscription addresses, or connect new calendars. Every change it makes is recorded in your change log, marked with the assistant's
	name.
</p>

<h2>Things to try</h2>
<ul class="tries">
	<li>“What should I work on today?”</li>
	<li>“Does anything not fit before its deadline?”</li>
	<li>“Add these deadlines from my syllabus: …”</li>
	<li>“I studied 90 minutes for Calculus this afternoon. Log it.”</li>
	<li>“I can only work one hour on Friday, and I'm off on the 24th.”</li>
	<li>“Move the BIO 201 lab report to next Tuesday at noon.”</li>
</ul>

<h2>If you use encryption</h2>
<p>
	With end-to-end encryption on, the approval screen asks whether to share a copy of your key with the assistant. If you don't, it still sees dates, hours and busy minutes, but not your titles, notes or names. If you do, the
	app's server keeps that copy, sealed with a secret key, only while the connection lasts. See the <a href="/privacy">privacy policy</a> for the details.
</p>

<h2>Disconnect</h2>
<p>
	Open <b>Settings → Connected assistants</b> and choose <b>Disconnect</b>. The assistant stops working at once, and any copy of your key is deleted. It can't undo what the assistant already read.
</p>

<h2>Questions</h2>
<p>Write to <a href="mailto:privacy@gityouracttogether.com">privacy@gityouracttogether.com</a>.</p>

<style>
	/* the document shell resets list markers and paragraph gaps; this page needs them */
	p + p,
	.steps + p {
		margin-top: 12px;
	}
	.steps,
	.tries {
		margin: 0 0 4px;
		padding-left: 22px;
	}
	.steps {
		list-style: decimal;
	}
	.tries {
		list-style: disc;
	}
</style>
