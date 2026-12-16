# Workforce Suite: demo prototype

A separate prototype covering the 9 modules / 118 features, plus task management, employee self service and training. It uses its own Supabase project and does not touch the CRM (`npm run dev`), its `.env` or its database.

## Run

```
npm run demo          # http://localhost:5050
npm run demo:reset    # wipe the demo data and load fresh sample data (do this before a demo)
```

Settings are in `.env.demo.local` (git-ignored): `DATABASE_URL` (session pooler, port 5432), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, `DEMO_PORT`, `ELEVENLABS_API_KEY` for the voice assistant and `OPENROUTER_API_KEY` for the AI features.

Sample data is dated relative to the day it is loaded, so reset on the day of the demo.

## Sample organisation

About 1,170 employees, 14 clients and 38 sites, arranged as on the hierarchy chart: Managing Director → Associate Director → Branch Managers (Gurugram & Noida; Bhiwadi) and support divisions → Field Officers → site Supervisors → site staff. All names are made up.

## Logins (password `Demo@2026`)

| User ID | Person | Sees |
| --- | --- | --- |
| `ceo` | Chief Executive Officer (top of the chart; the Managing Director reports to the CEO) | Everything |
| `admin` | Managing Director | Everything |
| `ad` | Associate Director | All business modules except Control Panel |
| `bm` / `bmbhiwadi` | Branch Managers | Operations, Recruitment, Attendance, their team |
| `field` | Field Officer | Mobile enrolment and field duty, one company only |
| `supervisor` | Site Supervisor | Self service and their guards |
| `guard` | Security Guard | Self service only |
| `hr` | HR Manager | Recruitment, Payroll, Compliance |
| `accounts` | Accounts Manager | Billing, Compliance, Salary |
| `crm`, `bd`, `marketing`, `gem` | Support divisions | Their own area |

Every login also gets Tasks, Employee Services and Learning. What they see there follows their place in the hierarchy.

## Walkthrough 1: the employee's day (about 8 minutes)

Use two browser windows (one normal, one private) to hold two logins at once.

1. **`guard` → Home**: a task waiting, trainings to finish, leave left.
2. **Employee Services → My Requests → Leave**: the form shows where it will go before submitting (Supervisor, then HR) with the hours allowed for each.
3. **`supervisor` → Approvals**: approve. **`hr` → Approvals**: approve. The guard's leave balance drops and attendance is marked "L".
4. **`guard` → My Requests → Security dress → Track**: late, and escalated to the Field Officer, Branch Manager and Associate Director.
5. **Learning → Fire safety basics**: watch, read, take the quiz, print the certificate.
6. **My Pay & Documents**: salary slip and ID card.

## Walkthrough 2: management (about 5 minutes)

1. **`admin` → Tasks → Organisation**: the hierarchy chart with open and late work against each name. Click a name to see their tasks.
2. **Team Overview**: filter by division or branch.
3. **`supervisor` → Task Board → New task** to a guard. The guard accepts it with a date, or declines with a reason and it comes back.
4. **Employee Services → SLA Dashboard**: what is late, by request type.
5. **Routing & SLA Rules**: change who approves a request and within how many hours.
6. **Learning → Completion Report**: who has not finished mandatory training.

## Walkthrough 3: the business modules (about 10 minutes)

1. On a phone (or `/m`), sign in as `field`, enrol a candidate with a photo.
2. **Recruitment → Approvals**: approve. An employee code is assigned and the person joins Payroll.
3. **Recruitment → ID Cards & Letters**: print the ID card and offer letter.
4. **Payroll → Attendance**: "Mark all present", change a day, Save.
5. **Payroll → Salary**: open a slip, export the wages register to Excel.
6. **Billing → Pending Bills**: generate a bill, view it, enter a payment, show the ledger.
7. **Compliance → PF & ESIC Challans**: download the files.
8. **Operations → Live Tracking**: the officer's day on a map.
9. **Control Panel**: create a user, link them to an employee, choose what they can open.

"All features" in the menu lists all 118 and opens the screen for each.

## What is simulated

- Escalation is worked out when a screen is opened. No email, SMS or push notification is sent.
- Leave entitlements (18 earned, 12 sick, 8 casual) and SLA hours are sample policy. Confirm the real ones.
- The training videos are short placeholder slides.
- Live Tracking shows duty entries the officer submitted, not continuous GPS.
- The "mobile app" is a phone web page, not a store app.
- PF, ESIC, LWF, bonus and GST calculations use simplified sample rules. PF/ESIC files and statutory forms need checking against current official formats before real use.
- Nothing is sent to government portals.
- Records are stored in one flexible table (`erp_records`); a production build needs proper tables, validation and audit history. It is sized to demonstrate 1,000+ employees, not load tested for many users at once.

## Phone testing

Use `http://<this computer's IP>:5050/m` on the same Wi-Fi. Phones only share real GPS over HTTPS, so over Wi-Fi "Get my location" records the site's location and labels it as a sample.

## Help assistant (chat and voice)

The **Help** button is at the bottom right of every screen. Sign in as `guard` and try:

1. “How many leaves do I have left?”
2. “Why is my salary less this month?”
3. “mujhe kal se 2 din ki chutti chahiye” → pick the leave type, give a reason, submit, then open the link.
4. Switch to हिन्दी, tap the mic and say “मेरी वर्दी फट गई है”.
5. “status”, or “status of REQ-0004”.
6. “There is a fire at the gate” → it gives 112 and the supervisor's numbers, and can log a report.

It answers from the person's own records and always asks before raising a request.

**What it is not:** it recognises set topics (leave, salary, attendance, requests, approvals, tasks, training, site and supervisor). It is not a general AI chatbot. Voice works in Chrome or Edge, needs internet, and the browser sends the audio to its own speech service. On a phone, the microphone needs the app to be hosted with HTTPS. Hindi read-aloud needs a Hindi voice on the device.


## Voice assistant, date ranges and forecast

- **Talk button** (bottom right, next to Help): a live voice conversation (ElevenLabs). It never speaks first: after the click it waits, then answers in natural spoken Hindi by default (English if the person speaks English). It opens screens, reads them, clicks, fills fields, changes the date range, and raises requests through the built-in helper. It works through the signed-in person's own login, so a guard cannot reach payroll by asking. It asks for a yes before anything is sent or changed. The two agents (English, Hindi) are created and updated automatically the first time someone talks after the server starts. The key stays on the server. Needs a microphone and internet.
- **Date range** (Home for admin / Associate Director, and Billing > Trends & Forecast): Today, This week, This month, Last month, Last 3 / 6 / 12 months, or Pick dates (up to a year).
- **Billing > Trends & Forecast**: KPIs for the chosen period, billed vs collected by month, attendance cover, a trend-based forecast (3 / 6 / 12 months, with a likely range), a "what if" planner (rates, hiring, wages, faster collection) and a target-margin solver. Method: straight-line trend through the last fully billed months; staff cost is people x the latest real cost of one person.
- Sample data now holds a year of bills and payments and staff joining over 18 months, so the trends have something to show.

## AI (OpenRouter)

- **Help chat**: leave, salary, attendance and request flows stay as fixed rules. Open questions ("how is the business doing", "which clients should I chase") go to the AI, which answers from a live summary of what that person may see. A guard gets no company figures.
- **AI briefing** on the home page of managers, and **Explain this forecast with AI** on Trends & Forecast.
- Only totals, months and client / site names are sent out: no phone numbers, addresses, bank details or names of ordinary employees. Models can be changed with `OPENROUTER_MODEL` and `OPENROUTER_FAST_MODEL` in `.env.demo.local`.

## Voice: free and premium

The Talk panel has two engines. **Free voice** (default) uses the browser's own speech recognition and voices (Edge has the most natural Hindi: Swara, Madhur) with the same AI and tools; it only costs the OpenRouter call. **Premium voice** is ElevenLabs (better voice, can be interrupted, uses its credits). Free voice needs Edge or Chrome, a microphone and internet; the person must wait for it to finish speaking (or press Stop talking).

## Deploying to Vercel

The repo includes `vercel.json`, `vite.demo.config.ts`, `script/build-demo.ts` and a prebuilt `api/index.js` (the Express API as one Vercel function).

1. Import the GitHub repo in Vercel. Framework preset: **Other**. The build command and output folder come from `vercel.json`.
2. Add these environment variables (Project Settings > Environment Variables): `DATABASE_URL` (use the Supabase **pooler** URL), `SESSION_SECRET` (any long random text), `ELEVENLABS_API_KEY`, `OPENROUTER_API_KEY`. Optional: `SMTP_*`, `NOTIFY_WEBHOOK_URL`.
3. Seed the database once from your computer: `npm run demo:reset`.
4. After changing anything under `server/erp` or `shared/erp`, run `npm run build:demo` and commit the updated `api/index.js`.

Notes: sign-in cookies are signed (`SESSION_SECRET`), so set it, or anyone could forge a login. The login rate limit is kept per function instance. The microphone needs HTTPS, which Vercel gives.

Speed on Vercel: `vercel.json` pins the function to Mumbai (`bom1`), next to the Supabase database (ap-south-1). Keep them in the same region; a function in the US makes every database call about 200 ms slower. Every push to the connected branch deploys automatically.

## Performance Dashboard (Tasks > Performance Dashboard)

For managers and above; each person sees their own team. Eleven sections: Company Overview, Department Performance, Employee Ranking, Individual Scorecard, Pending / Overdue Tasks, Scheduled vs Ad-hoc, Productivity Trends, Quadrant Time View, Quality & Rework, Manager Action Queue and Reports (CSV downloads). Filters: department, manager and the date range.

The score (0 to 100) is: verified output 40%, completion and due-date discipline 25%, quality and rework 20%, ownership and updates 10%, quadrant (important vs urgent) 5%. The weights can be changed on the screen. People are ranked only within the same role. A person needs at least 3 tasks in the period to be scored.

"Verified" means the person who gave the work checked it and rated it 1 to 5 (task window, or Manager Action Queue). Work can also be sent back for rework. New tasks ask for importance (quadrant) and hours. The demo carries three months of generated task history so the dashboard is full from the first login.

**Database connections on Vercel.** Every Vercel function instance opens its own connections, so use Supabase's **transaction pooler** (same host and user, port **6543**) for `DATABASE_URL` on Vercel. The session pooler (port 5432) allows only 15 connections in all and the site starts answering "Something went wrong". Keep 5432 in `.env.demo.local` for your own computer and for `npm run demo:reset`.

## Overview, role pages and phone view

- `/about` (also the first page for a visitor who is not signed in): what the product does, the six-step journey as a moving flow chart, problems solved, a card for each of the 14 roles and a picture of how phone check-in works.
- `/role/<login>` (for example `/role/guard`): the role in simple words with an everyday example, its flow chart, what it can do on a phone, and sign-in buttons.
- `/phone`: the real app inside an Android-style frame, with the screens each role would use on a phone. Inside this frame only, check-in falls back to the site's own map pin when the computer has no usable location, and says so on screen.
- `/login`: the plain sign-in page.

**Who sees what (beyond screens).** Branch Managers and Field Officers see and change only their own branch (their branch plus their team's). Bank account and identity numbers are sent only to administrators, payroll and compliance users (`server/erp/scope.ts`).
