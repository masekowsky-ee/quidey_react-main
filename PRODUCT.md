# Product

<!-- impeccable:product-schema 1 -->

## Platform

web, Android

Responsive web app on app.quidey.com, installable as a PWA (manifest, service worker, "Als App" in Settings). The native Android app is the same build in a Capacitor shell (`android/` in this repo, Google Play), so every change ships to both. There is no iOS app; on an iPhone it runs in the browser or from the home screen. The public landing page on quidey.com is a separate static Astro site (`../quidey_landing`).

## Users

School and university students, equally. Each user sets in Lernen whether they are at school or at university, and the mode decides which extras they see: school mode has the Untis timetable and the school grade scales, university mode adds exam periods, semesters, credits (ECTS) and a lecture timetable from an iCal link. They use Quidey mostly alone, to plan their studying towards exams and to focus on one task at a time, and with friends, to study side by side and keep each other going.

Users are German-speaking first (German is the default, English is available). Use is spread across a laptop at the desk and a phone in between.

## Product Purpose

Quidey is a study planner first: subjects, exams and the study sessions that lead up to them, put into the free time of the calendar, with a focus timer to work through them. Tasks, events and friends sit around it. It exists so studying feels manageable ("Eine Sache nach der anderen") and less lonely.

Success means people come back daily to see their next study step and work on it. The social features support that and bring people back: shared sessions, what friends are working on, and a ranking among friends.

## Positioning

The study planner leads. "Plan an exam" turns a date and a list of topics into a study goal, its parts and a schedule in the free gaps of the calendar; a plan that falls behind is replanned, and a photo or PDF of a topic list becomes subjects and topics. The AI lives inside these flows, not in a separate chat. The social motivation supports the planner: shared live study sessions count focus time for everyone in them, and the Gemeinschaft area (feed, cheering, daily and weekly challenges, levels and XP that grow from seed to ancient forest, a ranking among friends that anyone can leave) brings people back.

The calm promise applies to planning: the task list, focus and calendar stay quiet and uncluttered. All of this is privacy-first (no ads or tracking; external services only when you trigger them), built by one person. Quidey is free to use; one paid plan, Quidey Pro, adds heavier AI use.

## Operating Context

- Daily loop: open Home. The top card is the next study step (subject, exam, duration, Start focus); today's tasks and events sit below it. Start the step and run the timer.
- Lernen: subjects, exams and other goals with their parts; the planner puts sessions into the study windows. School or university mode per user.
- Planning: the calendar has month, week and agenda views, drag-and-drop between days, events with types, reminders (also by mail), and repeats (weekly, monthly or yearly, ending never or after N).
- Together: live shared sessions (members, shared tasks and events, a stopwatch for everyone, an activity feed, chat), direct messages and notifications in Postfach, and friends and profiles (`/u/:username`).
- Gemeinschaft: a feed of friends' focus days, completed challenges, levels and streaks, plus their own posts. Friends can cheer each other on. Levels unlock profile cosmetics (banners, frames, titles, showcase).
- Hidden from normal users, kept for testers (no code deleted): Arcade, Fun, Voice, Family and Boards.
- Statistiken: focus and event time per week, month or year, sessions, and completed tasks.
- Access: a closed beta. Users sign up, verify their email, request access with one sentence, and are approved by hand. Testers see unreleased features.

## Capabilities and Constraints

- Stack in use: React 19 + Vite, plain JavaScript, CSS Modules, Redux, react-router, `motion`, Socket.IO; backend Express + PostgreSQL. Full details in `CLAUDE.md`.
- Terminology (German UI): Aufgabe (task, ticked off by hand) vs. Event/Termin (needs a day, done once it is over), Fokus, Sitzung / Gemeinsame Sitzung, Zusammen, Postfach, Gemeinschaft, Statistiken, Family, Beta.
- Motion is the user's choice: minimal, normal or extreme. "Minimal" must be fully usable.
- Strict production CSP: no external scripts, styles, fonts or CDNs, and everything is self-hosted.
- Any feature that touches personal data updates the legal texts (Datenschutzerklärung etc.) in the same change.
- Money: Quidey is free to use. One paid plan, Quidey Pro (Pro and Max merged), at 3,99 € a month or 33 € a year, is for heavier AI use: the assistant chat (20 messages a day) and the AI flows (plan an exam, replan, scan a topic list) 10 times a day with the better model, against 3 a month with the smaller model on the free plan. Billing is built (Stripe on the web, Google Play in the app) but switched off until the beta ends (`VITE_PRO`, `PRO_BILLING`); nobody pays yet.

## Brand Commitments

- Name: Quidey. The wordmark and logo are in `public/icons/` and `../quidey_landing/src/components/Logo.astro`.
- Voice: a personal solo-maker voice ("ich schalte dich frei"). Direct, warm and plain, with informal "du" and gender-inclusive forms ("Freund:innen"). Tagline idea: "Eine Sache nach der anderen." / "Fang mit einer Sache an."
- Privacy is a product promise: no ads, no tracking, no cookies (only localStorage). Data is hosted at STRATO in Germany, external services only when you trigger or switch them on (the optional AI flows in Lernen), and the account can be deleted at any time with everything in it.
- Pricing is stated plainly and only as it is: free, or Quidey Pro at 3,99 € a month / 33 € a year. In the Android app only Google Play's own prices are shown, never Stripe or web prices.

## Evidence on Hand

- Real copy: the landing page texts in `../quidey_landing/src/copy.js` (de/en), app texts in `src/i18n/translations.js` and `src/i18n/communityTexts.js`, and legal texts in `src/legal/`.
- Assets: the logo and PWA icons in `public/icons/`, and the Remotion intro in `src/components/intro/`.
- Absent, never to be invented: testimonials, user counts, school or university partnerships, press, ratings, an iOS app.

## Product Principles

1. **The plan leads, friends keep you going.** The study planner and the next step come first. The social layer (live sessions, cheering, rankings among friends) supports it and should feel encouraging, never like a competition that shames.
2. **One thing at a time.** Planning and focus surfaces stay calm and uncluttered, and the current task is always the clearest thing on screen.
3. **Privacy stays a promise.** No ads or tracking, data hosted in Germany. External services only when you trigger or switch them on (the AI flows), and only with the data they need.
4. **The user sets the intensity.** Motion, theme, accent and how much shared content appears are the user's choice, and the quietest setting is a full product.
5. **A person, not a corporation.** Copy sounds like the one person who builds Quidey: honest about the beta and about what Pro costs and gives, never inflated.

## Accessibility & Inclusion

- Motion levels down to "minimal" plus reduced-motion support. Keyboard operation (e.g. the calendar's keyboard grid), focus visible on row actions, and touch alternatives for hover-only actions.
- Gender-inclusive German. Both languages stay complete (same keys in de/en, checked by tests).
