<div align="center">

<img src="docs/logo.svg" alt="ClearCalorie logo" width="96" height="96" />

# ClearCalorie

**A self-hosted calorie, exercise and health tracker with an AI coach.**

Log food and workouts, follow a weekly exercise plan with animated how-tos,
and get an AI-written review of your week, all on your own server.

![Next.js](https://img.shields.io/badge/Next.js_16-000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_4-06b6d4?logo=tailwindcss&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47a248?logo=mongodb&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ed?logo=docker&logoColor=white)

<img src="docs/screenshots/desktop-landing.png" alt="ClearCalorie landing page" width="900">

</div>

## ✨ Features

- **📊 Daily dashboard.** Calories left today, bars for protein, carbs, fat and
  saturated fat, today's workout, and your week in calories, protein,
  exercise and weight. New users get three steps to set it up.
- **🍽️ Food logging.** Calories and macros per entry, a Foods page
  for the ones you eat often (per 100 g, so "76g rice" is calculated exactly,
  or per serve, so "2 bread" is twice your "1 bread"), and optional
  **AI estimates**: type "2 eggs on toast with butter" and the AI fills in the
  numbers for you to review.
- **🏋️ Exercise plan and workouts.** Plan exercises per weekday, run guided
  sets with a tempo, voice or tone cues and music, and compare against last
  week's sets. Add optional ones, like a skipping rope routine, to swap in for
  a planned exercise on any day. Training on your own? A quick timer and the same music are on
  the Exercise page, and carry on as you look around.
- **🐰 3D exercise animations.** Over 40 built-in exercises, each with a looping
  3D how-to, the muscles it works, steps, form tips and common mistakes.
- **⚖️ Body tracking.** Weight trend, waist and body fat measurements.
- **📝 AI weekly reports.** Every Monday you get a review of last week:
  numbers computed in code, a summary written by the AI, the foods to cut back
  on, and up to three goals for the coming week that the next report follows up.
- **💬 AI coach.** Chat about your own data. The coach looks up your logs,
  plan, weight and reports, and can propose entries for you to confirm.
- **🔌 Claude Code access (MCP).** Connect Claude Code or any MCP client with
  a personal token and have it analyse your logs, plan, weight and reports.
  Read-only unless you let a token add or log foods or change your exercise
  plan, and it works without configuring
  an AI service.
- **📶 Works offline.** Add it to your home screen and open your pages without
  a connection. Food, exercise and measurements you log are kept on the device
  and sent once you're back online. Needs HTTPS (or localhost).
- **🌗 Light and dark themes**, with layouts built for both desktop and mobile.

The AI features work with any OpenAI-compatible API (OpenAI, OpenRouter, Groq,
Gemini, Ollama, LM Studio) and are hidden unless you configure one.

## 📸 Screenshots

### Desktop

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop-dashboard.png" alt="Dashboard"><p align="center"><b>Dashboard</b></p></td>
    <td width="50%"><img src="docs/screenshots/desktop-reports.png" alt="Weekly report"><p align="center"><b>Weekly report</b></p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop-coach.png" alt="AI coach"><p align="center"><b>AI coach</b></p></td>
    <td width="50%" align="center"><img src="docs/screenshots/exercise-animation.gif" alt="3D exercise animation" width="360"><p align="center"><b>3D exercise how-to</b></p></td>
  </tr>
</table>

### Mobile

<table>
  <tr>
    <td width="25%"><img src="docs/screenshots/mobile-dashboard.png" alt="Mobile dashboard"></td>
    <td width="25%"><img src="docs/screenshots/mobile-logs.png" alt="Mobile food log"></td>
    <td width="25%"><img src="docs/screenshots/mobile-reports.png" alt="Mobile weekly report"></td>
    <td width="25%"><img src="docs/screenshots/mobile-coach.png" alt="Mobile AI coach"></td>
  </tr>
  <tr>
    <td align="center"><b>Dashboard</b></td>
    <td align="center"><b>Food log</b></td>
    <td align="center"><b>Weekly report</b></td>
    <td align="center"><b>AI coach</b></td>
  </tr>
</table>

## 🚀 Getting Started

You need Node.js 22 and MongoDB 4.4 or later.

```bash
npm install
cp .env.example .env    # set NEXTAUTH_SECRET and DATABASE_URL, e.g. mongodb://localhost:27017/clearcalorie
npm run db:migrate      # apply data migrations
npm run db:seed         # optional: demo user with sample data
npm run dev             # http://localhost:3000
```

Demo login: `demo@example.com` / `password`

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` / `npm start` | Build and run for production |
| `npm run lint` | Run ESLint |
| `npm test` | Run unit tests |
| `npm run test:e2e` | Build and run Playwright end-to-end tests |
| `npm run db:migrate` | Apply pending migrations (`db:migrate:status`, `db:migrate:down`, `db:migrate:create -- <name>`) |
| `npm run db:seed` | Seed the demo user |
| `npm run db:reset` | Empty the database, migrate and seed |
| `npm run reports:generate` | Write any due weekly reports now |

## 🐳 Docker Compose

The image bundles MongoDB, so a single container is all you need. It applies
migrations on start and keeps its data in the mounted volume.

```yaml
services:
  web:
    image: ghcr.io/rubinders/clear-calorie:main
    ports:
      - '3000:3000'
    environment:
      NEXTAUTH_SECRET: change-me-to-a-random-secret-at-least-32-characters
      # The exact origin users open in the browser
      NEXTAUTH_URL: http://localhost:3000
      # Optional: turns on AI estimates, weekly reports and the coach
      # AI_BASE_URL: https://api.openai.com/v1
      # AI_API_KEY: sk-xxxxxxxx
      # AI_MODEL: gpt-4o-mini
      # Optional: use your own MongoDB instead of the bundled one
      # DATABASE_URL: mongodb://user:password@db.example.com:27017/clearcalorie
    volumes:
      - ~/clearcalorie:/app/data
    restart: unless-stopped
    stop_grace_period: 30s
```

```bash
docker compose up -d
```

Then open [http://localhost:3000](http://localhost:3000). The repo's
[docker-compose.yml](docker-compose.yml) lists every option, including rate
limiting (Upstash) and verification emails (Resend).

> The bundled MongoDB needs a CPU with AVX (x86) or ARMv8.2 (ARM). On older
> hardware such as a Raspberry Pi 4, point `DATABASE_URL` at an external
> MongoDB 4.4.

## 🔌 Claude Code (MCP)

ClearCalorie serves an [MCP](https://modelcontextprotocol.io) server
at `/api/mcp`, so Claude Code (or any MCP client) can look at your data and do
the analysis. Tokens are read-only unless you tick what else one may do when
creating it.

1. Open **Profile → Claude Code access (MCP)**, name a token and create it.
   The token is shown once; only a hash is stored.
2. Run the command shown with it, e.g.

   ```bash
   claude mcp add --transport http clearcalorie https://your-host/api/mcp      --header "Authorization: Bearer cc_…"
   ```

3. Ask Claude things like *"compare my protein on training days and rest days
   over the last 3 months"* or *"how does my weekly weight change follow my
   calorie average?"*

The tools are the AI coach's lookups: profile and goals, daily totals, food
and exercise logs, saved foods, the exercise plan, weight, body measurements, weekly
reports and the exercise catalog. Each permission adds a tool:

| Permission | Tool | What it does |
| --- | --- | --- |
| Add foods to my Foods page | `add_saved_food` | Saves a new food; never changes one you have |
| Log food I ate | `log_food` | Logs a meal, today or earlier, calculated from your saved foods or with numbers it gives |
| Add and change exercises in my plan | `change_exercise_plan` | Adds a built-in exercise to your weekly plan, or changes one in it |

These save at once, without the coach's confirm cards, and nothing can be
deleted over MCP.
One call reads up to 366 days, and dates are
days in your timezone (as last seen by the app). Revoke a token on the same
card to cut its access. Use HTTPS when the server is reachable beyond your own
network, since the token travels in a header.

## ⚙️ Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | MongoDB connection string, with the database name in the path |
| `NEXTAUTH_SECRET`, `NEXTAUTH_URL` | Session signing secret and the app's public origin |
| `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` | OpenAI-compatible endpoint for AI features. The coach needs a model with tool calling and streaming. `AI_API_KEY` is optional for local servers |
| `WEEKLY_REPORTS` | Set to `off` to stop the hourly weekly-report job |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Rate limiting |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Verification emails |

Health notes, food and exercise logs are sent to the configured AI service
when you use AI estimates, weekly reports or the coach.

## 🧱 Tech Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · MongoDB with
Mongoose and migrate-mongo · NextAuth.js · Recharts · Three.js · Tone.js ·
decimal.js for exact nutrition arithmetic.

## 📁 Project Structure

- `app/`: pages and API routes (App Router)
- `components/`: React components, including the 3D exercise animations
- `lib/`: auth, data access (`lib/data/`), models (`lib/models/`), AI chat tools and the exercise catalog
- `migrations/`: data migrations ([migrations/README.md](migrations/README.md))
- `scripts/`: seed, reset and weekly report scripts
- `docs/`: how the exercise animations are built ([docs/exercise-animations.md](docs/exercise-animations.md))
