---
name: gsdt-film
description: "Make the video of a finished phase for the client: a main video (the jobs) and an \"other cases\" video (what happens when things go another way). Drafts the project's people and their world in .planning/PERSONAS.md, writes the phase's <P>-FILM.md (scenes, steps, captions, data), runs gsdt-film check and gsdt-film run, fixes the take or reports the product bug it shows, and takes the one look at the tile sheet. Use when a phase with screens has passed its checks and the client should see it, when the owner asks for a video or a demo of a phase, or when gsdt-film run left scenes out."
---

# gsdt-film — a video of each phase, from one file

The client sees each finished phase as a video: a **main video** (the jobs the
user comes to do) and an **other cases** video (what happens when things go
another way: the same thing twice, a missing value, a limit reached). The
toolkit films it from one file. Nobody films by hand and nobody writes a
script per clip.

Start it through the active provider's skill mechanism (Claude:
`/gsdt-film …`; Codex: `$gsdt-film …`). The commands hold the rules; this
skill holds the know-how. Check `gsdt-film --help` for the exact forms.

## When

- A phase with screens whose checks passed: the UI check, the look, the owner
  test.
- Or a phase that already landed. The film file is then added in a batch
  worktree, like any change to a landed phase.
- Web screens only for now.

The flow (`gsdt-flow`) names this step `film` last, after `validate` and
`secure`, so no code changes after the video; it never holds the phase.

## The commands

```
gsdt-personas init                     # the stub of .planning/PERSONAS.md
gsdt-personas status [--json]          # the people, the counts, what is wrong
gsdt-film init [<N>]                   # the stub of <P>-FILM.md, scenes from the jobs and examples
gsdt-film check [<N>]                  # the lint, no browser, free
gsdt-film run [<N>] [--part main|other] [--scene <id>] [--version <name>]
gsdt-film status [<N>] [--json]        # the state, each scene, the videos, each version (read-only)
gsdt-film init [<N>] --version <name>  # <P>-FILM.<name>.md, a copy to translate
gsdt-film journey [<name>] [--version <name>] [--list]
```

`--repo` picks the checkout. `<N>` defaults to the phase of this worktree.

| Exit | Meaning |
|---|---|
| 0 | done (`run`: each scene this run filmed was filmed; the last line says if the whole film is clean) |
| 1 | refused, a problem in the film file, or a scene of this run was left out |
| 3 | could not run: `reason=` no-film, no-personas, no-url, remote, no-ffmpeg, env, no-playwright, seed, ffmpeg, crash, no-runner, no-journeys |
| 64 | usage |

A run needs the personas, the app running on this machine (`url:` of the film
file, else the layout file, else `.gsd.conf` `ui_url`), a seed, and `ffmpeg`
and `ffprobe` on `PATH`. The videos go to the film dir, outside the repo
(`.gsd.conf` `film_dir`).

## 1. The people first

`.planning/PERSONAS.md` is one file for the whole project. If
`gsdt-personas status` says it is not filled, draft it. Read what the project
already knows: the knowledge base (`.planning/domain/`), the requirements, the
`user:` lines of the layout files.

- **People:** one person per kind of user. A name that fits the product's
  market and language, a role, their jobs, device and language.
- **World:** the places, records and values the screens will show. They must
  look real and agree with each other: names like real names, prices like
  real prices, dates that make sense together, sums that add up, phone numbers
  and ids in the local format. Never a real person's private data.
- **Rules:** the caption rules the owner gave. Words captions must never use
  go on one `- never say: <word>, <word>` line.

Nobody approves this file. Write it, say where it is in one line, go on. The
owner edits it when they like; a rule they give later is added there.

## 2. The film file

`gsdt-film init <N>` writes the layout's sign-in, the phase's jobs as scene
titles, and its worked examples as a list to pick from. Fill them in.

- **Main** = the jobs, in the order a new user would meet them.
- **Other cases** = the worked examples worth showing, and refusals, one per
  scene.
- A scene is one idea, about 30–90 seconds.

```
title: Sites and rooms
url: http://localhost:3007
seed: scripts/gsdt-film-seed.sh

## Sign in: Mona
start: /sign-in
- fill: Username = mona
- fill: Password = {env:FILM_MONA_PASSWORD}
- click: Sign in
- see: Today

## Main
story: Mona sets up the clinic's rooms on her first morning.

### Scene: Add the first room
as: Mona
start: /rooms
- say: Mona opens the rooms list. It is empty.
- click: Add room
- fill: Name = Room 101
- click: Save
- see: Room 101
- say: The room is on the list, ready to book.

## Other cases

### Scene: The same room twice
as: Mona
fresh: yes
start: /rooms
- click: Add room
- fill: Name = Room 101
- click: Save
- see: A room with this name already exists
- say: The same name is refused, with the reason.
```

The steps are the walk's words (`click:`, `fill:`, `select:`, `press:`,
`see:`) plus `say:`, `go:` and `hold:`. The sign-in runs off camera.

The frame: by default the app is shown larger than life (a 1280-wide browser
scaled up to the pane); `at: <width>` changes the width.

## 3. Captions

The captions make or break the video.

- Say what the viewer sees and why it matters to the business, in the present
  tense, in the product's own words. One thought per caption.
- Use names, as the personas' rules say.
- Only a text in "double quotes" is checked against the screen (F7); a claim
  without quotes is NOT checked. Quote the words that matter, read exactly
  from the screen, and never claim what the viewer cannot see.
- No file names, ids or tech words.

## 4. The data

The seed (`scripts/gsdt-film-seed.sh`, or `seed:`) builds the personas' world
in a local database. It can run again and again. The project's own seed is a
base: overlay the personas' world on it, and rename anything it names like
test data ("UAT …", "Test …") — the runner refuses that on camera.

The seed gets the environment the run was started with (so it uses the
database named there) plus `GSDT_FILM_URL`, `GSDT_FILM_PART`,
`GSDT_FILM_SCENE` and `GSDT_FILM_VERSION` (empty for the base). Make it refuse to run against a database that is not the
film's. `fresh: yes` runs it again before a scene that needs a clean start.

Data that looks like test data is refused on camera (F2–F4). `allow:` is only
for a word that is real in this product (a clinic's "Blood test").

## 5. Film it

`gsdt-film check <N>` first (no browser, free), then `gsdt-film run <N>`. Read
the summary lines. A scene that fails a check is left out, never "fixed in the
edit".

| Code | Refused when |
|---|---|
| F1 | a step failed, or a `see:` text never showed |
| F2 | the text looks like test data (`foo`, `UAT`, `Test User`, `test1`; not "Blood test" or "20 bar") |
| F3 | a raw id shows |
| F4 | a placeholder shows (`{{…}}`, `${…}`, `%s`) |
| F5 | an error surfaced: a page error, a 5xx, or an alert that says error |
| F6 | a spinner stays on screen |
| F7 | a caption quotes a text that is not on screen |
| F8 | a caption holds a `never say` word |

A name the runner cannot find comes back with the names that are on screen:
pick the right one. A step named like two things on screen goes to the one in
the open dialog. `check` already warns about a `fill:` value or a caption
that F2–F4 would refuse.

What to do:

- **A problem of the film file** (a wrong name, a missing `see:`, a caption):
  fix the file, then film only that scene: `gsdt-film run <N> --scene <id>`.
- **A problem of the product** (an error toast, a raw id on screen, a spinner
  that stays): it is a bug. Do not film around it and do not hide it. Leave
  the scene out, record the bug the way the project records bugs (a to-do, or
  the phase's gaps), and say so in the report. `allow:` and a changed caption
  are never used to get past a real bug.

## 6. The one look

When the run is clean, open each video's tile sheet once (the path is
printed). Check the title, the pane, the caption bar, nothing cut off, no
blank tile. That is the only picture you open. Everything else is checked by
text.

## 7. Other versions

One video per phase by default. Add a version (Arabic, dark) only when the
owner asks for it: declare it in `PERSONAS.md`:

```
## Film
versions: ar, dark
- ar: do: click: العربية
- dark: scheme=dark
```

Before you write the `ar` line:

- Find where the app keeps the language: this browser's storage, the
  account, or the browser's own language.
- Kept per browser, or a switch always on screen: `do:` alone. It runs
  before every scene, so make it safe to repeat (a step that fails when the
  app is already in Arabic fails every take).
- `locale=<tag>` (optional) only when the app follows the browser's
  language. Then the sign-in page is in it too: the version file needs its
  own translated `## Sign in:` block.
- Take every on-screen name from the app's own translation files. Never
  guess one.
- A message with a changing part (a name, a number): a partial `see:` with
  the fixed words only.
- Names of places and records are data: they stay as typed unless the data
  has a second name.

`dark` needs no file of its own. A language version needs its film file:
`gsdt-film init <N> --version ar` (a copy of the base as it is now), then
translate the titles, the captions and every on-screen name a step or a
quote uses; `other: <words>` renames "Other cases". A person's line may
carry `name[ar]: <name>` for the captions. The runner checks the quotes
(F7, `"…"`, `“…”` or `«…»`). `gsdt-film run <N>` films the base, then each
version; videos end in ` (AR).mp4`. Only the base video counts for the flow.

## 8. Journeys

A journey is one video told as one story, joined from scenes already filmed
in several phases. Make one after the phases it draws from are filmed.
Order the scenes as the business day goes, not as the phases were built.
Write `.planning/FILM-JOURNEYS.md` (nobody approves it):

```
## Journey: Opening a new clinic
story: Mona sets up Green Valley Clinic and takes the first booking.
- 3: add-a-room
- 4.1: take-a-booking
```

A version's card and file: `title[ar]:` and `story[ar]:` under the journey.
`gsdt-film journey --list` shows what is filmed; `gsdt-film journey` makes
each journey whose scenes are all filmed, and names the command that films
a missing one.

## Cost rules

Filming by hand once cost about a billion tokens.

- At most one helper per video part, and only when a part is long. A helper
  stops at about 60 turns and reports what is left.
- Long output goes to a file; read its end.
- Never read a log, a page's HTML or a result file whole when a `grep`
  answers. Never open single frames.

## Secrets

A password is `{env:NAME}` in a sign-in `fill:` only. It is never written to
a file, a caption or the output.

## What to tell the owner at the end

- The video paths and their lengths (each version's too).
- The scenes left out and why, each with the bug it shows.
- The state from `gsdt-film status <N>`. Say "clean (runner-checked)", never
  "approved".

## What it never does

- Never uses the user's own browser or a window on their screen.
- Never films an app that is not on this machine.
- Never commits a video or writes one inside the repo.
- Never invents what the product should do: a scene shows what was built and
  agreed.
- Never asks the owner to approve the personas or the video.
- Never edits a result file.
- Never runs the seed against anything but the local film database.
- Never names a real customer or person in the personas.
