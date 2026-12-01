# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Anyone who plans work against deadlines and a limited number of hours: university students taking several courses at once (the first audience), and equally researchers, freelancers, professionals and people running side projects. They set up a plan on a laptop (add courses or projects, import deadlines from a syllabus or a brief, set how many hours they can work each weekday, scan the calendar) and open it on their phone every day to see what to do today and tick it off. Both contexts are first-class. Multi-user: each person has a private account; people sign up separately.

## Product Purpose

The app plans the days for you. A person enters deadlines (exams, assignments, readings, projects, client or research work) with an estimated time and a difficulty, plus how many minutes they can work each weekday. The app spreads the work across the days before each deadline, never exceeding the daily limit, and warns early when something won't fit. Success is a person who opens the app, sees today's short list, does it, and trusts that the rest of the plan is handled.

## Positioning

A to-do app lists tasks and a calendar holds events; neither decides what to work on today. This app does: deadlines and available hours go in, a day-by-day plan comes out, and it re-plans instantly whenever work is logged, an estimate changes, or a day's availability changes. Overload is surfaced before it becomes a missed deadline. Think of it as a small, time-aware Jira with a git-flavoured workflow: commit a deadline, branch a line of work, merge dependencies. It is not only for students; coursework is the example the product was built around.

## Operating Context

- Daily check-in on a phone: today's chunks of work, tick them off, close the app.
- Weekly or occasional planning on a laptop: add or import courses and items, adjust availability and one-off day overrides, scan the week or month.
- Syllabus import: the app provides a copyable prompt; the user pastes it with their syllabus or project brief into any AI chatbot, then pastes the JSON reply back. The app validates it, shows a preview to edit, and imports on confirm.
- Sign-in by emailed magic link or Google.

## Capabilities and Constraints

- Item kinds: exam, assignment, reading, project, other. Difficulty 1–5. Estimates in minutes (entered as hours in imports).
- Scheduler runs client-side in WebAssembly (Rust): work is placed in 30-minute chunks; exam study ends the day before the exam; harder and bigger items start earlier; anything that can't fit is reported as overloaded with the shortfall in minutes.
- Progress is logged work; the plan is always derived, never stored.
- Must feel instant: all of a user's data is loaded once and every change updates the screen before the save completes.
- Stack: SvelteKit (Svelte 5), Tailwind CSS v4, Supabase (Postgres, auth, row-level security).
- Required views and actions: Today list, week view, a Timeline (Gantt chart: each item as a bar from when its planned work starts to its deadline, grouped by course, with today marked), a quick "add item/task" action reachable from every screen, and availability editing: weekly hours per weekday plus marking specific dates unavailable or changing their hours.
- Privacy: encrypted in transit and at rest; optional end-to-end encryption (a passphrase and a recovery key encrypt course and item text in the browser, so the server cannot read it); Settings → Your data downloads everything as JSON. English and French.
- Planned, not built: month calendar, drag-to-pin a chunk to a day, AI-assisted search over course material (RAG), calendar export.

## Brand Commitments

- Working name: "Git Your Act Together" (the repository name). Not confirmed as the final name.
- Interface wording: plain and direct (labels, empty states, warnings). Tone beyond that is undecided.

## Evidence on Hand

No real users, testimonials, screenshots or usage data yet. Do not invent any.

## Product Principles

1. Today first. The answer to "what do I do now?" is always one glance away.
2. The plan is a promise. Never schedule past a deadline or over a daily limit; when the math doesn't work, say so early and say by how much.
3. Instant feedback. Ticking, editing or changing availability re-plans on the spot, with no waiting state.
4. Low-effort input. Getting a semester in (import, quick add) should take minutes, not an evening.
5. Calm under pressure. People open this when stressed (exam week, a deadline crunch); it should reduce noise, not add to it.

## Accessibility & Inclusion

No product-specific requirement established. Course colours must not be the only way to tell courses apart (they are user-chosen and may collide).
