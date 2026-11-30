# ThunderQuiz

Live classroom quizzes for Southern Utah University. The projector shows the question, a PIN, and a QR code. Students join from their phones with a nickname. No student accounts.

A sample quiz, **Quant Research Basics**, is already in the library under **Quant Guest Lectures**.

## In class

1. On the projector laptop, open the public site (not `localhost`) and choose **Host sign in**.
2. Open **Quant Research Basics** (or another quiz) and click **Present**.
3. Students scan the QR code, or open the same site and type the 6-digit PIN, then enter a nickname.
4. Click **Start quiz**. Each question runs for the time set on that question (20 seconds unless you changed it).
5. When the timer ends, or everyone has answered, the projector shows the correct answer and how many picked each choice. Phones show whether that student was right and the points they earned.
6. Click **Next** for the top 5, then **Next** again for the following question. After the last leaderboard, **Next** shows the podium.
7. Press **N** or the right arrow on the projector laptop instead of clicking, if that is easier.

Faster correct answers score more. An instant correct answer is worth 1000 points. A correct answer as the timer expires is worth 500. Wrong answers and no answer score 0.

A phone that refreshes, or drops off classroom Wi-Fi and comes back, rejoins the same game with its score. The projector page can be refreshed too. The host sign-in lasts two weeks on that browser.

## Run it on this computer

Requires Node.js 22.

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:43123](http://127.0.0.1:43123).

The local host password is `thunderbird`. It is printed on the sign-in page only when you have not set `HOST_PASSWORD`. Do not use that default on a public URL.

With no `DATABASE_URL`, quizzes are stored in `data/thunderquiz.sqlite`. That file survives restarts on this computer. It is not committed to git. Set `DATABASE_URL` to use Postgres instead, the same way Render does.

## Host password

Set `HOST_PASSWORD` before anyone else can reach the server. Students never use it. It only protects the library, the editor, and the projector controls. Without it, a student who can guess the address could edit quizzes or skip ahead to the answer.

```bash
HOST_PASSWORD='a long password you choose' DATABASE_URL='postgresql://…' npm start
```

In production the server refuses to start until both `HOST_PASSWORD` and `DATABASE_URL` are set. `npm run dev` is the local SQLite mode and does not need `DATABASE_URL`.

Copy `.env.example` if you want the variable names in one place. This app reads the real environment, not a `.env` file, unless you load one yourself.

## Add a quiz

Sign in, then **New quiz**. Set the course label (for example `COMM 4504 Health Communication` or `COMM 3507 Sports PR`), the title, and each question:

- Prompt
- 2 to 4 choices
- The correct choice, marked with the radio button
- Seconds, from 5 to 120. Leave it at 20 unless the question is long.

**Save quiz**, then **Present** from the library. **Duplicate** makes a second copy. **Delete** removes it from the library. A game already on the projector keeps the copy it started with.

## JSON import

**Import JSON** on the library page. Paste a quiz, or choose a `.json` file. Import always creates a new quiz. It does not overwrite one you already have.

A full example is in `examples/quant-guest-lectures.json`. The shape is:

```json
{
  "title": "Quant Research Basics",
  "course": "Quant Guest Lectures",
  "description": "Optional one-line description.",
  "questions": [
    {
      "text": "Exercise frequency, when the researcher changes the message, is the:",
      "choices": ["Dependent variable", "Independent variable", "Sampling frame"],
      "correctIndex": 0,
      "timeLimitSeconds": 20
    }
  ]
}
```

Rules the importer checks:

- `course` and `title` are required. `class` is accepted as another name for `course`.
- 1 to 40 questions. Each question needs 2 to 4 different choices.
- Mark the answer with `correctIndex` (0 is the first choice) or with `correct` set to the choice text, exactly.
- `timeLimitSeconds` is optional and defaults to 20. Whole numbers from 5 to 120 only.
- You can paste one quiz, an array of quizzes, or `{ "quizzes": [ ... ] }`. Up to 20 at a time.

The sample quiz is for trying the room. Its answers are in that JSON file, so use a different quiz if the score matters.

## Deploy for $0 (Render + Neon)

Render's free web service has no disk and sleeps after 15 minutes with no visitors. Quizzes are stored in Postgres, so they are still there after a cold start. The live game (PIN, scores, who has answered) stays in memory and is gone if the service sleeps or restarts. A phone can refresh and rejoin during class. It cannot rejoin a game from yesterday.

WebSockets work on the free tier. While the projector page is open, those connections count as traffic, so the site stays awake for the class. Close the tab when you are done. Free instances include 750 hours a month, and sleeping time does not count.

**Open the site a few minutes before class.** The first visit after a nap takes about a minute while Render starts the service. Neon’s free database also wakes on that first request. Students who hit a sleeping site see Render’s loading page until it is up.

### Environment variables

Set these on the Render service. Render fills in `PORT` itself.

| Name | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST_PASSWORD` | a password only you know |
| `DATABASE_URL` | the Postgres URL from Neon (or Supabase, or any standard Postgres) |

Neon: [neon.tech](https://neon.tech) → free project → copy the connection string. It looks like `postgresql://…@….neon.tech/neondb?sslmode=require`. Paste that whole string. ThunderQuiz turns on TLS for that URL. The same string works for Supabase.

The first boot creates the tables and the Quant Guest Lectures quiz.

### This Origin repo

Render cannot clone this private Origin repository. It has no login for it. You need either a GitHub or GitLab repo Render can see, or a public Docker image.

**Simplest path (GitHub, still $0):** create a GitHub repo from this project and push it. In Render, **New** → **Blueprint**, pick the repo. `render.yaml` selects the free Docker service and asks for `HOST_PASSWORD` and `DATABASE_URL`. Render shows an `https://….onrender.com` address on the service page. Open that address on the projector, not `localhost`.

**No GitHub:** build a public image and point Render at it.

```bash
docker build -t docker.io/YOUR_DOCKERHUB_NAME/thunderquiz:latest .
docker push docker.io/YOUR_DOCKERHUB_NAME/thunderquiz:latest
```

In Render, **New → Web Service → Existing Image**, image `docker.io/YOUR_DOCKERHUB_NAME/thunderquiz:latest`, instance type **Free**. Set the three environment variables above. Later updates are another `docker push`, then **Manual Deploy** in Render. A public git URL (Render’s “Public Git Repository”) also works if the code is on a public host. A private Origin URL does not.

## What is stored

Quizzes are rows in Postgres when `DATABASE_URL` is set, and in `data/thunderquiz.sqlite` when it is not. The live game is only in the server’s memory.
