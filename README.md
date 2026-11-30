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

Quizzes are stored in `data/thunderquiz.sqlite`. That file survives restarts. It is not committed to git.

## Host password

Set `HOST_PASSWORD` before anyone else can reach the server. Students never use it. It only protects the library, the editor, and the projector controls. Without it, a student who can guess the address could edit quizzes or skip ahead to the answer.

```bash
HOST_PASSWORD='a long password you choose' npm start
```

In production the server refuses to start until `HOST_PASSWORD` is set.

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

## Deploy so phones can join

This environment cannot sign in to a hosting account. Railway is the shortest path that keeps WebSockets up and keeps the quiz file across deploys. A hobby plan is a few dollars a month and does not sleep in the middle of class. Fly.io is the command-line alternative. `fly.toml` is already in the repo.

### Railway

1. Create a GitHub repo from this project and push the code.
2. Sign in at [railway.com](https://railway.com) → **New Project** → **Deploy from GitHub** → choose that repo. It builds the `Dockerfile`.
3. Open the service → **Volumes** → add a volume mounted at `/data`.
4. **Variables**:
   - `HOST_PASSWORD` = the password you want on the projector
   - `DATA_DIR` = `/data`
   - `NODE_ENV` = `production`
5. **Networking** → **Generate Domain**.
6. Open that `https://…` address on the projector laptop, sign in, and present a quiz. The QR code uses whatever address is in the browser bar, so do this on the public address. Phones on campus Wi-Fi cannot open `localhost`.

The first boot creates the Quant Guest Lectures quiz. Later edits stay on the volume when you redeploy.

### Fly.io

From this folder, after [installing flyctl](https://fly.io/docs/flyctl/install/) and `fly auth login`:

```bash
fly apps create suu-thunderquiz
fly volumes create thunderquiz_data --region den --size 1
fly secrets set HOST_PASSWORD='a long password you choose'
fly deploy
```

If the app name is taken, change `app` in `fly.toml` and use that name in `fly apps create`. The volume name must match `source` in `fly.toml`. Denver (`den`) is the closest region to Cedar City. `min_machines_running = 1` keeps the process awake for class.

## What is stored

One SQLite file, `thunderquiz.sqlite`, inside `DATA_DIR`. It holds quizzes and any game still in progress. Games that have ended are removed after 12 hours. Anything untouched for 24 hours is removed. Copy that file if you want a backup.
