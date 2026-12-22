# Plan: a video of each phase (`gsdt-film`) and the project's personas

Status: all four parts built. Agreed 2026-12-21. Built: part 1a
(the personas file, the film file, the lint, `gsdt-personas`, `gsdt-film
init|check|status`, `run` up to the runner), part 1b (the runner,
`src/film-run.ts`), the skill `gsdt-film` and the user docs; then the fixes
from filming a real app (F2 made precise, one story for `--scene` runs, F1
names what is on screen, the init stub, the larger frame, the film dir's
marker); part 2, the flow step `film` (§4); part 3: personas in the layout step
and the owner test; part 4: versions and journeys (§6). Not released.

## The problem

The owner shows each finished phase to the client as a video: one main video
and one "other cases" video. Today that is done by hand, per project, in a
session of its own, after the phase landed.

1. **Every project rebuilds the same pipeline.** A stage helper (two browser
   panes, captions, a visible cursor, the join) is copied from the last
   project and drifts.
2. **One script per clip.** A project ends with hundreds of one-off scripts,
   probes and retakes. Nothing says which are current.
3. **The flows are learned twice.** The phase already wrote down who uses the
   screens, their jobs, the worked examples and the owner test's scenarios. The
   filming session reads none of it and finds the flows again.
4. **Bugs are found on camera.** Filming a phase whose checks did not pass
   means retakes.
5. **It is checked by eye.** Test-looking data, raw ids, an error toast or a
   caption that says what the screen does not show are found by opening
   pictures, which costs a lot.
6. **Every step invents its own people.** The layout step asks who the user
   is in each phase, the owner test makes up its own names, the videos a third
   set.

## What we build

1. **Personas, one file per project** (`.planning/PERSONAS.md`): the people
   (name, role, jobs, device, language), their world (the places, records and
   real-looking values around them) and the caption rules. The agent drafts it
   from the knowledge base; nobody approves it; the owner edits it when they
   like. Videos use it first; later the layout step and the owner test read
   it too (part 3).
2. **A film file per phase** (`<P>-FILM.md`): the scenes of the main video
   and of the "other cases" video, written in the step words the walk already
   has, plus captions. One file, no script per clip.
3. **One runner in the toolkit** (`gsdt-film run`): it plays the film file in
   a real browser, records it, refuses a bad take by reading the page (never by
   looking at pictures), and composes one 1920x1080 mp4 per video.
4. **A flow step** (part 2): a phase with screens films itself after its
   checks passed. It never holds a landing back.
5. **Journeys** (part 4): a video across several phases is a list of scenes
   to join. Extra versions (another language, dark) only when the project asks.

### The owner's rules (decided 2026-12-21)

- Data on screen looks real, never like test data.
- Nothing here needs the owner's approval: not the personas, not the video.
  A video whose take passed the runner's checks is "clean (runner-checked)".
- Filming never blocks a phase from landing.
- Captions only; no voice.
- Videos stay out of git.
- Every project with screens films, unless `.gsd.conf` says `film = off`.
- With personas, the layout step takes the user from the file without asking;
  the jobs and the sketch are still agreed with the owner.

### Not now

- Phone screens. The film file names no browser API, so a phone driver can be
  added later without changing a scene.
- A film file that is also the e2e test.
- Refilming only the scenes whose screens changed. (The result file records the
  code hash now, so this can be added without a new format.)

## 1. The personas file

`.planning/PERSONAS.md`, project level, committed. `src/personas.ts` is its one
parser (`personasParse`) and `personasState` THE answer to "does this project
have personas" (`missing` → `stub` → `ok`).

```markdown
# Personas

## People
- Mona: front-desk lead at Green Valley Clinic — jobs: books visits, checks patients in; device: office computer; language: en
- Karim: clinic manager — jobs: sets prices, reads the month's report; device: laptop; language: en

## World
- clinic: Green Valley Clinic, 14 Garden Road
- doctor: Dr. Salma Adel, dentist
- visit price: 350.00
- patient: Omar Hassan, born 12 Mar 1988

## Rules
- Captions use names only.
- never say: he, she
```

- A **person** line: `- <Name>: <role> — <key>: <value>; <key>: <value>`. The
  name is the id (unique, compared case-insensitively). Known keys: `jobs`,
  `device`, `language`; an unknown key is kept as text.
- A **world** line: `- <kind>: <value>`. Free text; it is what the film data is
  made from. The same kind may appear many times.
- A **rule** line is prose for the agent, except `- never say: <word>, <word>`:
  those words are refused in a caption (whole words, any case).
- The stub (`gsdt-personas init`) carries a marker line; a file with the marker,
  or with no person, is `stub`.
- No secrets ever: a password is `{env:NAME}` in the film file's sign-in, never
  here.

Command `gsdt-personas`: `init` (the stub; needs `.planning/`; never over a
filled file), `status [--json]` (the state, the people, the counts). Exit 1
refused, or `status` found problems in the file (two people with one name, a
person with no role); a state (`missing`, `stub`) is not a failure, as with
`gsdt-stack status`; 64 usage.

## 2. The film file

`<P>-FILM.md` in the phase folder. `src/film.ts` is its one parser
(`filmParse`) and `filmProblems` the one lint.

```markdown
# Film: 3 Sites and rooms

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
- select: Type = Consulting room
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

- Header keys: `title:` (the video's title; default the phase's name),
  `url:` (default the `url:` of `<P>-LAYOUT.md`, then `.gsd.conf` `ui_url`),
  `seed:` (a command; default `scripts/gsdt-film-seed.sh` when the repo has it;
  `seed: none <reason>` to film without), `app:` (where Playwright is; default
  as the UI check finds it), `allow:` (a text the bad-take check would refuse
  and that is real here; repeatable).
- `## Sign in: <Name>`: `start:` and steps, as `## Sign in` of the layout file.
  Run before each scene of that persona, **off camera**. `{env:NAME}` values
  are read in the runner only and never reach a file or the output.
- `## Main` and `## Other cases`: the two videos. `story:` is the line on the
  opening card. A file with no `## Other cases` makes one video.
- `### Scene: <title>`: `as:` one persona, or two (`as: Mona, Karim`, side by
  side; a step for the second is written `- [Karim] click: Approve`; a step with
  no name is the first's). `start:` the path the scene opens (per persona:
  `start[Karim]: /approvals`). `fresh: yes` runs the seed again before this
  scene; by default the seed runs once per video. `at:` a viewport width.
  One pane: by default 1280 wide with the pane's aspect ratio (1280x730),
  scaled UP to the 1560x890 pane (lanczos), so the app shows ~22% larger;
  `at:` is scaled to fit the pane, never above 1.5x, and a narrower width (a
  phone, 375) is not stretched: it keeps the default's height and scale,
  centred. Two panes keep 1180x1000 shown at 940x796.
- Steps: the walk's words (`click:`, `fill:`, `select:`, `press:`, `see:`) and
  three of the film's own: `say: <caption>` (shown while the next steps run,
  and held long enough to read), `go: <path>`, `hold: <ms>`. A scene id is its
  title in lower case with dashes.
- A persona named in `as:` must be in `PERSONAS.md` (`ok`); a caption must
  hold no `never say` word; a `{env:NAME}` may appear only in a sign-in `fill:`.

## 3. The runner

`gsdt-film run [<N>] [--part main|other] [--scene <id>]`, in the checkout that
has the phase folder (the phase's worktree, or any checkout for a landed
phase). `src/film-run.ts`, a sibling of `src/ui-check.ts`: it resolves the
PROJECT's Playwright the same way and uses the library API only. It also needs
`ffmpeg` and `ffprobe` on `PATH`.

Per video part: the seed, then per scene:

1. A fresh browser context per persona, recording video; the cursor and click
   ring are injected (a real pointer is not in a recording).
2. The persona's sign-in, off camera.
3. `start:`, then the steps at a human pace: the pointer glides to its target,
   typing is key by key, a caption is held `max(1800, 55 × its length)` ms.
4. **The bad-take checks, after every step, by text and events, never by
   opening a picture:**

   | Code | Refused when |
   |---|---|
   | F1 | a step could not be done, or a `see:` text never showed; a name not found comes back with up to 5 names that are on screen for that kind of step, nearest first (`nearestNames`) |
   | F2 | visible text looks like test data: the markers `foo`, `foobar`, `baz`, `lorem ipsum`, `asdf`, `qwerty`, `dummy`, `example.com`, `[object Object]`, `undefined`, `NaN`, `TODO`, `UAT` anywhere (the last three in that case only); `test` only where it looks like data, not language — a line or cell that is just test (`Test 2`), a token glued to digits or separators (`test1`, `qa.test@…`), or `Test` and a placeholder noun (`Test User`) — so "Blood test" and "20 bar" pass; `null` only as a whole cell |
   | F3 | a raw id is visible: a UUID, or 24+ hex characters |
   | F4 | a placeholder is visible: `{{…}}`, `${…}`, `%s` |
   | F5 | an error surfaced: a page error, a response of 500 or more, or a visible alert whose text has `error`, `failed` or `went wrong` — unless a `see:` of the scene names that text (an "other case" that shows a refusal on purpose; once named it stays excused for the scene, so the steps after the `see:` pass too). A page error or a 5xx is never excused |
   | F6 | a spinner is still on screen 4 s after a step (`aria-busy="true"`, a `progressbar` with no `aria-valuenow`, a class name with `spinner` or `loading`) |
   | F7 | a caption quotes `"text"` that is not on screen while it is shown |
   | F8 | a caption holds a `never say` word (also refused by the lint, before a browser opens) |

   `allow:` lifts F2–F4 for one text. When a step's name matches several
   visible elements and a dialog is open (`dialog[open]`, `role="dialog"`,
   `aria-modal="true"`), the runner takes the one in the topmost dialog (the
   UI check keeps its own rule). A refused scene is not joined; the video
   is made from the scenes that passed and the result says which were left
   out. Nothing is "fixed in the edit". The checks are pure functions in
   `src/film-checks.ts`; the page is read by a small collector (the body's
   `innerText`, the visible alerts and toasts, whether a spinner shows) and by
   the `pageerror` and `response` events, after the start page and after every
   step. F1's step timeout is 15 s (`GSDT_FILM_STEP_MS`); a step is F1 also when
   the start page or a sign-in step fails. F7 is checked when the next caption
   replaces it, or at the end of the scene, against every text seen while it
   showed (both panes).
5. The scene is composed with `ffmpeg`: a dark 1920x1080 frame, the title on
   top, the pane (or two panes with the persona's name over each, the active
   one outlined), the caption bar below. Blank frames at a page change (a run
   of at most 10 near-white frames between two frames that are not) are
   replaced by the frame before them. "Near-white" is YMIN ≥ 235 of the frame
   scaled down to 32x18 first, so the pointer's dot does not make a white page
   count as content; the frames are dropped with `select` and the frame before
   repeated by `fps=25`, so the captions keep their times. The ffmpeg argument
   arrays and the filter graph are built by pure functions
   (`src/film-compose.ts`); the graph goes through a file (`-/filter_complex`
   from ffmpeg 7, `-filter_complex_script` before). Every scene and the card
   are encoded with the same parameters (1920x1080, 25 fps, H.264 `yuv420p`,
   SAR 1:1, left chroma, `+faststart`) so the join copies.
6. Per video: an opening card (the title and `story:`, 4 s), then the scenes
   joined in order. One tile sheet of each video (a frame every 5 s) is saved
   for the one look the agent takes.

Output: `<film dir>/<NN> <title>.mp4`, `<NN> <title> - other cases.mp4`, raw
scenes and sheets in `<film dir>/.raw/`. The film dir is `.gsd.conf` `film_dir`,
else `~/Movies/<repo>-journeys` when `~/Movies` exists, else
`~/Videos/<repo>-journeys`. It must be outside the repo. The runner leaves a
marker file `.gsdt-film` in it when it first writes there; a folder that
already has files and no marker (videos made another way) gets one line
before filming — `⚠ <dir> already has files this command did not make —
videos go there too (film_dir in .gsd.conf changes it)` — and the run goes
on. It never deletes or renames a file it did not make. `status` shows the
film dir.

Safety: `url:` must be this machine (`acceptUrlLocal`); anything else is exit
3 `reason=remote`, with no flag to lift it in this version. The seed runs in
the checkout as the `.gsd.conf` `install` command does (`bash -c`, `sh -c` on
Windows), with `GSDT_FILM_URL`, `GSDT_FILM_PART` and `GSDT_FILM_SCENE` set,
before each video and again before a `fresh: yes` scene that is not the
first one filmed in that video; a nonzero exit is exit 3 `reason=seed` with
its last line. Only headless Chromium of the project's Playwright is used,
never the user's own browser; the browsers are closed and the work folder
removed on every path, also on SIGINT/SIGTERM.

`--scene <id>` films that scene only, then joins its part again from this
take and the earlier takes (`.raw/<P>/<id>.mp4`) of the part's other scenes
that the result file lists as filmed; a scene filmed earlier whose take is
gone is left out with that reason. Without `--scene` every scene of the
part(s) is filmed again. The run's summary prints this run's scenes first
(`✔` / `✖`); the scenes it did not film are one line per group at most —
`from earlier takes: …`, `still left out from an earlier run: <id> (F2), …`,
`not filmed yet: …` — never a `✖`. The last line and `gsdt-film status` use
the same words, from one function (`filmResultSummary`): `clean
(runner-checked)` when every scene of every part of the film file is filmed,
whatever order the runs came in, else `incomplete — <why>` (`Other cases not
filmed yet`, `1 scene left out (<id>)`). A part with no scene that passed makes no video (an
older one is left in place, and the run says so).

Result file `<P>-FILM-RESULT.md` in the phase folder (written by the runner
only): `status: clean | incomplete | error`, `code:` (the UI check's inputs
hash, `uiInputsState`), `film:` (the hash of the film file and, of the
personas, `## People`, `## World` and `## Rules` — plus a version's own `## Film`
line, never the rest of `## Film`: `filmCurrentHash`, `personasFilmText`; a
result from before, hashed over the whole personas file, still counts while
that file is unchanged), one line per scene (`filmed <seconds>` / `left out — <code>: <why>`),
the two videos by their file names (the folder is the film dir: the file is
committed, so it holds no machine path; `status` prints the full path) and
their lengths. It never carries a secret, and a
`{env:…}` value is redacted from every line. A run merges with the earlier
result (`filmResultMerge`): the scenes and video of a part it did not run are
kept; `status: clean` only when every scene of the film is filmed (the state
is read from the scenes, not from this line). A run that
could not film once the film file passed its lint (`no-ffmpeg`, `no-runner`,
`env`, `no-playwright`, `seed`, `ffmpeg`, `crash`) writes `status: error` with
its `reason:` and keeps the earlier scenes and videos (`filmResultError`), so
the flow's `film` step closes instead of naming the same run again; `no-film`,
`no-personas`, `no-url`, `remote` and a lint problem write nothing (the step
stays open: the agent fixes the file or the setup).

The result file's shape (`filmResultText` / `filmResultParse` in
`src/film.ts`): `status:`, `code:`, `film:`, `taken:` and, for an error,
`reason: <word>: <detail>`; then per part (`## Main`, `## Other cases`) the
`video:` file name and its `length:` in seconds, and one `- <scene id>: filmed
<seconds>` or `- <scene id>: left out — <code>: <why>` line per scene.

Exit codes: the exit of a run is about the scenes filmed IN THIS RUN only — 0
when each of them was filmed (the film can still be `incomplete` because of a
scene or part this run did not film: the last line says so), 1 when one of
them was left out, or the lint found a problem (nothing runs); 3
`reason=…` could not run (`no-film`, `no-personas`, `no-playwright`,
`no-ffmpeg`, `remote`, `env` (a `{env:NAME}` with no value: the names only),
`seed`, `ffmpeg`, `crash`, `no-url`, `no-runner`); 64
usage (also `--scene` naming no scene of the part). `run` checks in this order:
the film file (`no-film`), then the lint's `no-personas`, `no-url` and `remote`
(exit 3), then any other lint problem (exit 1), then `ffmpeg` and `ffprobe`
(`no-ffmpeg`), then it hands one `FilmJob` to `runFilm` of `src/film-run.ts`.
`GSD_FILM_RUNNER` (an absolute path to a `.mjs` that exports `runFilm`) swaps
the runner, for tests; a path that is not one is `reason=no-runner`.

Other subcommands: `init [<N>]` (the stub of the film file: the layout's own
`## Sign in` as a real `## Sign in: <first persona>` block with its `start:`,
steps and `{env:…}` names (else a generic example in the comment); the phase's
jobs (`## Tasks` of `<P>-LAYOUT.md`) as the Main scenes, each with only a
title, `as:` (the first person of the personas) and `start:`; its worked
examples (`EX-<n>` of `<P>-SPEC.md`) as a comment list to pick from, each cut
to 100 characters, then one placeholder scene under Other cases; the header
comment says where the default `url:` comes from), `check [<N>]` (the lint, no
browser; exit 1 with the problems; a warning, such as a scene with no `say:`,
or a scene's `fill:`/`select:` value, caption or `story:` that F2–F4 would
refuse on camera, does not fail it), `status [<N>] [--json]` (always 0). It
never commits.

## 4. The flow step (part 2)

`filmStep` (in `src/film.ts`) is THE answer to "is the `film` step open":
`none` (no screens, `ui_gates = off`, the UI exemption — the same helpers the
UI and acceptance steps use — or `film = off`) → `missing` → `incomplete` →
`stale` → `ok`, with the reason in words. Only `missing` is open (no film file,
or no result file). `gsdt-flow-next` names the step `film`
last, just before `done`: after `ui-approve`, the code review, `validate` and
`secure`, so no code changes after the video and its `code:` still matches:
`run=gsdt-film run <N>`, the note loads the `gsdt-film` skill and gives the
order (the people first when `.planning/PERSONAS.md` is not filled, then
`gsdt-film init`, the scenes, `gsdt-film check`, `gsdt-film run`), `then=`
commits the film file and the result (and the personas file and the seed
script when they are new), never a video. A film that ran and left scenes out,
could not run (`status: error`) or went stale does not reopen the step, so the
flow never loops on it; it needs no fresh session and no reviewer, and the
owner approves nothing.

The guard has no film rule. `flowFinishGate` prints one warning line, with or
without `flow = strict` (`⚠ no video of phase N yet (gsdt-film run N) — it
does not hold the phase`, or the state in words for an incomplete or stale
film); the exit and every other gate are unchanged.

Doctor: T040 lists ` film` for a merged phase whose film is `missing` or
`incomplete`, with the fix in a batch worktree, only in a project that films
(`personasState` is `ok`), so older projects do not flood. A stale film is no
debt on the base: a landed phase's film is always older than the code there,
because later phases change it (the owner test likewise lists only a fail).
T097 (a warning, once per repo): a phase with screens, `film` not off, and the
personas file missing or a stub. T098 (a warning): a project that films with no
ffmpeg on PATH. `--fix` has no new action.

The film's `code:` is `filmCodeState`: `uiInputsState` without the film's own
seed script (`scripts/gsdt-film-seed.sh`, or the path `seed:` names). The film
file, the result and the personas are in `.planning/`, outside that hash; so
committing them, or fixing the seed, does not put the film out of date.

## 5. Personas for the layout step and the owner test (part 3)

Built. `gsdt-personas show [<Name>] [--json]` prints the people (or one), one
line each in the file's shape (`personaLine`), for a step to paste; exit 3
`reason=no-personas` when the file is missing or a stub.

- **The layout step** (`gsdt-ux`, part `design`, step 2): `gsdt-personas
  status`; filled → `gsdt-personas show`, the person whose jobs fit the
  phase's screens (two only when two kinds of user really use them) becomes
  `user:` (name, role, situation), and the owner is not asked who the user is;
  the agent says in one line whom it took. No one fits → the agent adds the
  person to the file and says so. Missing or a stub → `gsdt-personas init`,
  fill it, then the same; the owner is asked once only when nothing the
  project knows says who uses the screens. The jobs and the sketch are agreed
  with the owner as before. `gsdt-ui layout` and the LAYOUT template say so.
- **The owner test**: `acceptPersonasFile` gives the room the checkout's
  `PERSONAS.md` only when `personasState` is `ok`; it is copied and scrubbed
  like the other files (the wall and the secret handling are unchanged). Both
  briefs list it; run 1 says to act as the person a scenario is about and to
  take values from their world (a record the test makes still starts with
  `UAT`); both say only the requirements decide pass or fail. With no filled
  file the room and both briefs are byte-identical to before (a test pins
  the brief hashes).
- `flow-next`'s layout lines, the guard's layout message, the flow skill's
  `layout` part and the rules block say the same: `user:` from the personas,
  the jobs agreed with the owner.

## 6. Journeys and versions (part 4)

### Versions

One version, the base, by default. Extra versions only when the project asks
for them, in `PERSONAS.md`:

```markdown
## Film
versions: ar, dark
- ar: do: click: العربية
- dark: scheme=dark
```

`versions:` names them (lower case letters, digits, `-`; `base` is the
default video's name). Each name has one `- <name>:` line, `;`-separated:
`locale=<BCP 47 tag>` (optional: the browser context's locale, over the
persona's language — only for an app that follows the browser's language, and
then its sign-in page is in that language too, so the version file needs its
own translated `## Sign in:`), `scheme=dark|light` (its color scheme), and any
number of `do: <step>` — the walk's step words, run off camera right after the
sign-in of every scene (no sign-in: on the scene's start page), for an app that
keeps the language per browser or has a switch on screen. It runs before every
scene, so it must be safe to repeat; when it fails, the F1 why names the line
and says so. A listed version with no line, a line for a name not listed, and
an unknown key are problems (`personasProblems`). A person's line may carry
`name[<version>]: <name>` among its `;` items: that version's caption name tag
and pane label show it; scenes and steps keep the base name. A `name[x]` for a
version not listed is a problem. Declaring a version, or another one, never
makes a filmed video stale (the `film:` hash, §3).

A version's film file, `<P>-FILM.<name>.md`, is optional: a complete film
file with the titles, captions and every on-screen name a step or a quote uses
translated. Without one the version is filmed from `<P>-FILM.md` (right for
`dark`). The lint holds it to the base: the same parts, the same number of
scenes in the same order, and per scene the same `as:` people and `fresh:`;
the scene ids are the BASE file's by position (`filmVersionMerge`), so
retakes, results and journeys use one id per scene in every version. `url:`,
`seed:`, `app:` and the sign-ins come from the base file unless the version
file gives them. A version file for a name that is not declared is a problem.
`gsdt-film init <N> --version <name>` writes a copy of the base with a header
saying what to translate and what to leave (the base as it is on disk at that
moment). A film file (base or version) may give `other: <words>` in its header:
it stands for "Other cases" on that video's card and "other cases" in its file
name (`<P> <title> - <words> (AR).mp4`); a version file without one takes the
base's, as with `title:`. Each piece the runner draws reads in its text's
direction (`textDir`: the first strong character; Arabic or Hebrew → `rtl`):
the caption bar (a flex row under `dir="rtl"`: the name tag first, on the
right, the caption after it), the top bar (the phase title on the right, the
scene title after it) and the card. F7 also reads `“…”` and `«…»` quotes; `never say` words apply
as written (an Arabic caption is not held to an English word unless it holds
the word itself).

`gsdt-film run <N>` films the base, then each version in the order of
`versions:` (`--version <name>` films one; `--version base` only the
default). Each version is a separate run of the same runner (`FilmJob`
`version` and `look`): its own result file `<P>-FILM-RESULT.<name>.md`, its
raw takes `<film dir>/.raw/<P>.<name>/`, its videos `<P> <title> (AR).mp4`
and `<P> <title> - other cases (AR).mp4`, and the seed gets
`GSDT_FILM_VERSION`. The exit is the worst of the versions it filmed (3 over
1 over 0); a version that cannot start does not stop the next. `status`
lists each version in the same words. The flow's step, the finish warning
and doctor's T040 hold the base video only.

### Journeys

A journey is one video joined from filmed scenes of several phases, told as
one story. This file replaces the argument form planned first
(`gsdt-film journey "<name>" <N>:<scene-id> …`): the order of a business day
is worth keeping and checking, so it lives in `.planning/FILM-JOURNEYS.md`,
written by the agent, approved by nobody:

```markdown
## Journey: Opening a new clinic
story: Mona sets up Green Valley Clinic and takes the first booking.
title[ar]: افتتاح عيادة جديدة
story[ar]: منى تجهز عيادة الوادي الأخضر وتأخذ أول حجز.
- 3: add-a-room
- 3: add-a-room-type
- 4.1: take-a-booking
```

The lint (`journeyProblems`, `src/film-journey.ts`): a phase with no folder
or no film file, a scene id the phase's film does not have, two journeys with
one name, a journey with no scene, a name (or a `title[x]:`) that cannot be a
file name, a `title[x]:` / `story[x]:` for a version `PERSONAS.md` does not
declare. With `--version ar` the card and the file use `title[ar]:` and
`story[ar]:` (`<title[ar]> (AR).mp4`); without them, the base name and story,
and `--list --version ar` adds a one-line note to that journey.

`gsdt-film journey [<name>] [--version <name>] [--list]`: for each journey
(or the one named) every scene must be filmed — in its phase's result file
for that version, with its composed take in `<film dir>/.raw/<P>[.<name>]/` —
else the journey is not made and the output names each missing scene with
the command that films it; the others are still made. A made journey is a
new opening card (the name, the `story:`) and the scenes' takes, joined WITH
a re-encode through `FILM_ENCODE` / `FILM_FINISH` (`journeyArgs`: takes
filmed by an older toolkit may carry other parameters, so never a stream
copy), to `<film dir>/<name>.mp4` (or `<name> (AR).mp4`), and its tile sheet
in `<film dir>/.raw/journeys/`. No app and no seed: the headless browser
only draws the card. Nothing is written in the repo (nothing gates on a
journey). `--list`, or `gsdt-film status` with no phase outside a phase
worktree, shows each journey and whether each scene is filmed; `status` also
lists, from the film dir, every version each journey was made in (the file
name, and its length when `ffprobe` is there). Exit 0 every
journey asked was made, 1 one was not, 3 `reason=no-journeys` (no file, none
defined, an unknown name) or the runner's reasons.

## Build order

1. Personas file, the film file, the runner, `gsdt-film` for one phase, the
   skill `gsdt-film`. Web only.
2. The flow step.
3. Personas in the layout step and the owner test.
4. Journeys and versions.

## Tests

- `tests/ts/p19-film.test.ts`: the two parsers, the lint, the states, the
  caption timing, the bad-take text checks as pure functions, the ffmpeg
  argument builders. A new `pNN-` number needs a line in `tests/shards.json`.
- `tests/node/film.test.ts`: the commands (`gsdt-personas`, `gsdt-film init |
  check | status`, `run` up to the point a browser is needed, every exit
  code and reason) with a stub runner.
- `tests/node/film-browser.test.ts`: the real runner against the static fixture
  server (`tests/fixtures/film/`), with `GSD_PLAYWRIGHT_ROOT` and `ffmpeg`;
  skips without either (`GSD_TEST_REQUIRE_BROWSER=1` fails without a browser,
  `GSD_TEST_REQUIRE_FFMPEG=1` without ffmpeg). One clean film (two parts, a
  sign-in with a secret, two personas, the seed; both mp4s 1920x1080 and as
  long as the card plus the scenes), one scene per bad-take code F1–F7 (F1
  with the names on screen), a `--scene` retake of a scene that passed while
  another was left out (exit 0, one "still left out" line, the same words as
  `status`), a name matched by a page button and a dialog button (the dialog's
  is clicked), a failing seed, no Playwright. `GSDT_FILM_PACE=fast`
  keeps it short.
