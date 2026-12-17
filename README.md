# LearnPath: Your Smart Study Planner

Course: CSE251 Software Engineering, Alamein International University.

## Team
- Hassan Hisham Hassan (24102349)
- Saad Mohamed (24100412)
- Mohamed Wageh Ibrahim (24100445)
- Ahmed Mohamed Abd el Halim (24100493)
- Yasmine Ahmed (24100664)
- Haneen Ehab (24102094)

## Stack
React (Vite) + Tailwind CSS + Lucide icons, Node.js + Express, SQLite (better-sqlite3), JWT auth.

## Run locally
Requires Node.js 18 or newer.

```bash
unzip LearnPath-CSE251.zip && cd LearnPath
npm install            # installs the root tools
npm run install:all    # installs server and client packages
npm run dev            # API on :4000, app on http://localhost:5173
```

The database `server/learnpath.db` is created and filled with demo data on the first run.
Demo login: `hassan@aiu.edu.eg` / `123456`.

Optional settings go in `server/.env.example` (copy to `server/.env` and export the values: `PORT`, `JWT_SECRET`, `DB_FILE`).

## Deploy
One service serves both the API and the built app.
- **Render** (Web Service): Build command `npm run install:all && npm run build`. Start command `npm start`. Set `JWT_SECRET`.
  The free tier has no persistent disk, so the SQLite file resets on redeploy. Attach a disk and set `DB_FILE` to its path to keep data.
- **Vercel**: host `client/` as a static site (Root Directory `client`, build `npm run build`, output `dist`) and change the `/api` calls in `client/src/api.js` to your Render URL.

## Architecture: 12 subsystems and 24 requirements
All server code is in `server/`. Routes are in `index.js`, algorithms in `logic.js`, schema and demo data in `db.js`.

| Subsystem | FRs | Where |
|---|---|---|
| SS1 Identity Management | FR-1, FR-2 | `/api/auth/*`, `/api/profile`, sleep/wake window blocks scheduling (`freeSlots`) |
| SS2 Availability Mapping | FR-3, FR-4 | `/api/availability`, `/api/calendar/*`, `weeklyFreeHours` |
| SS3 Curriculum Management | FR-5, FR-6 | `/api/subjects`, `/api/topics`, `subjectsRanked` |
| SS4 Effort Estimation | FR-7, FR-8 | `remaining`, `recalibrate`, auto-Hard on grade under 60 |
| SS5 Cognitive Profiling | FR-9, FR-10 | `/api/cognitive`, Focus page test |
| SS6 Focus Control | FR-11, FR-12 | Focus page timer, Page Visibility API |
| SS7 Grade Tracking | FR-13, FR-14 | `/api/grades`, `mastery` (14-day decay) |
| SS8 Weakness Analysis | FR-15, FR-16 | `/api/analytics`, `remedial`, `/api/schedule/remedial` |
| SS9 Exam Tracking | FR-17, FR-18 | `/api/exams`, `priorities` |
| SS10 Revision Planning | FR-19, FR-20 | `exams` (revision mode, collisions, time warning), round-robin in `generate` |
| SS11 Progress Monitoring | FR-21, FR-22 | `PATCH /api/sessions/:id`, `markMissed`, `reschedule` |
| SS12 Schedule Rebalancing | FR-23, FR-24 | `generate`, `/api/schedule/emergency` |
