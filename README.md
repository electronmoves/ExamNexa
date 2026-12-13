# Examnexa — CUET PG SCQP09 CBT Simulator & Performance Tracker

Personal CUET PG (SCQP09) examination simulator and deep performance tracker built with React, Vite, Express, KaTeX, Recharts, and local SQLite (`node:sqlite`).

## Quick Start

Requires **Node.js 22.5+** (uses the built-in `node:sqlite` module).

```bash
# First time only
npm install
npm install --prefix client
npm run build

# Every time
npm start
```

Open **http://localhost:5000** in your browser.

For frontend development with hot reload:
```bash
# Terminal 1
npm run dev:server

# Terminal 2
npm run dev:client
```

## Five Pages
1. **Home** — Imported question sets, configurable exam start (default 75 Qs / 90 mins / +4 / −1), resume *Saved For Later* tests, previous test history, and local DB Backup/Restore.
2. **Import** — Copy AI Prompt button, JSON paste (max 75 questions/import), validation, duplicate detection, and live LaTeX math & code preview.
3. **Examination** — Authentic NTA / TCS iON CUET PG SCQP09 interface (Instructions screen, 5 palette shapes, live status counters, collapsible sidebar, countdown timer, Save For Later, Question Paper modal, no language switcher, hidden answers until submit).
4. **Results** — Net/Gross/Negative score, weighted accuracy, speed on correct vs. wrong, new vs. repeated breakdown, answer transitions (`Right → Wrong`, `Wrong → Right`), per-question historical stats, Retry Wrong & Skipped, and Flag/Fix Answer with automatic re-grading.
5. **Analytics** — Tests completed, total attempted, true weighted overall accuracy, normalized score & speed trends, subject/topic accuracy, question-level mastery bank, and Practice Weak/Flagged tests.

## Local Database
Stored at `data/examnexa.db`. Use the **Backup DB** / **Restore** buttons on Home or Analytics anytime to export or restore a full JSON snapshot.
