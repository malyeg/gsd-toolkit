# Plan: style options, the style page, the color and font check (0.18.0)

Status: built on branch `style-options`: the core in `fd5c090`, then items
1–8 of "Left to do" (tests, goldens, skills, rules text, docs, the doctor
warning). Merging and the 0.18.0 release wait for the owner's yes.

## Why

The UX side of the UI gates is strong: the job comes first, a sketch is
clicked through, the built pages are measured and walked. The look is weaker
in two places.

1. **The look is agreed in words.** `DESIGN.md` is text. The design-system
   step only named three existing systems; the user never saw them together.
2. **Nothing measures drift.** A later phase can use a new color or font and
   no check says so. The rules are about layout, not about staying inside the
   design system.

The owner also asked for one thing in so many words: when a design system is
built, he wants **three options with different styles to pick from first**.

Claude Design (claude.ai/design) is not part of this. The toolkit must work
with any provider, and the three built options give the same "pick by eye"
step inside the toolkit.

## What the user sees

In the "Design system" phase (or the first phase with screens):

1. The agent builds one sample screen of the product three times, in three
   clearly different styles (`/gsd-sketch`). Real pages, opened in a browser.
2. The user picks one, or names the parts to mix. A mix is built as a new
   option and shown again.
3. The agent fills `DESIGN.md` from the winner and builds the tokens, the base
   components and one **style page** that shows them all.
4. From then on `gsdt-ui check` holds the colors and fonts of every page
   against the style page. What is not on it is a finding (C11).

## Decisions (settled; do not reopen)

**The style choice lives in `DESIGN.md`.**

- `style:` names the `/gsd-sketch` folder with the style options, like
  `sketch:` in a `<P>-LAYOUT.md`. `style: existing <where>` is for a look the
  project already has (a brand book, a UI kit, screens in the code).
- `uiDesignState` (`src/ui.ts`) is still THE answer. Its states, in order:
  `missing` → `nostyle` → `badstyle` → `fewstyles` → `nowinner` → `stub` →
  `ok`. The style states come before `stub`: pick first, then write down.
- Three options: `UI_STYLE_OPTIONS = 3`. They are counted from the sketch
  README's `## Variants` list (`- **A: name** — …`), the format gsd-core's
  sketch writes (`uiSketchVariants`). gsd-core itself asks for "2-3", so the
  step text must ask for three.
- **Old files keep working.** A `DESIGN.md` with no `style:` line at all is
  from before 0.18.0 and is judged as before: `stub` or `ok`. Only the new
  stub (written by `gsdt-ui design`) has the line. Never make an old, filled
  `DESIGN.md` fail.

**The style page.**

- `style_page:` in `DESIGN.md` names the page of the app that shows the
  design system (a path like `/style`, or a whole URL).
- It is not a gate of the design-system step: the page does not exist yet
  when `DESIGN.md` is filled. The phase builds it. It is checked like any
  page when the phase lists it in `pages:`.

**C11: colors and fonts held against the style page** (`src/ui-check.ts`).

- The style page is the measure. No token file is parsed: CSS variables,
  Tailwind, a theme object all end up as painted colors.
- A color = what is painted: the text color of an element with its own text,
  a background that is not see-through, a border with a width. Any CSS color
  syntax (`rgb`, `hsl`, `oklch`, `color()`) is turned into `#rrggbb` through a
  canvas. Alpha is left out: a see-through green is still that green.
- A font = the first family of the computed stack, lower case.
- Not read: pictures, SVG, gradients, shadows, `::before`/`::after`, states
  the page is not in (hover, focus). Say so in the docs.
- The palette of the style page is the union over the three widths.
- A finding's target is `<value> · <element>`, so a waiver can name the color
  or the font. C11 is waivable (`waive:` in the LAYOUT, with a reason).
- The style page is not held against itself.
- Walked jobs: read at every kept step (a popup or an error shows colors the
  page did not have), one finding per value per walk.
- "Not checked" is never a pass:
  - no `style_page:` line (an old `DESIGN.md`) → **Listed**: `C11 | * | * | not run …`
  - the line is empty, or the page does not open → **Not checked** (fails with
    `ui_gates = strict`, like every unchecked line).

**Left out on purpose.**

- No new default layout rule (R11). It would change the look file of every
  project on the defaults.
- No new doctor code. T080 already covers "no design system"; its text now
  says what is open (`uiDesignWhat`).
- No Claude Design link, no `/design-sync` reminder.

## Built so far (`fd5c090`)

| File | What |
|---|---|
| `src/ui.ts` | `DesignState`, `uiDesignState` (style states, the legacy rule), `uiDesignKey`, `uiDesignWhat`, `uiSketchVariants`, `UI_STYLE_OPTIONS`; the stub text: `style:`, `style_page:`, a `## Style` section |
| `src/commands/flow-next.ts` | the `design-system` step: one text per state |
| `src/guard.ts` | rule 5's text for `gsd-ui-phase` |
| `src/commands/doctor.ts` | T080 / the note say what is open (`uiDesignWhat`); item 8 below makes it a warning |
| `src/commands/ui.ts` | `gsdt-ui design` prints the next thing per state; `jobText` passes `stylepage` (both `check` and `walk`) |
| `src/ui-check.ts` | `palette` (in the browser), `stylePalette`, `drift`, `styleUrl`, `samePage`; C11 in `shoot` and at each walk step; `job.c11` → the report; `WAIVABLE` has C11 |
| `tests/fixtures/ui/style.html`, `drift.html` | a style page; a page with one color and one font outside it, plus things that must NOT be findings (another syntax, a see-through color, a hidden element) |
| `tests/node/ui-browser.test.ts` | "C11: colors and fonts are held against the style page" — passes in a real browser |

## Left to do

1. **Per-module tests**: a new `tests/ts/p16-style.test.ts`, and
   `"tests/ts/p16-*.test.ts"` in `tests/shards.json` (group `ts-e`).
   - `uiDesignState`: one fixture per state; `existing <where>`; an old file
     with no `style:` line (stub and filled).
   - `uiSketchVariants` (0, 2, 3; no README; no `## Variants`), `uiDesignKey`
     (no file, no line, empty line, a value), `uiDesignWhat`.
   - `jobText`: `stylepage` line present (a value, empty) and absent (null).
   - `drift()` (pure): in-palette, off-palette color, off-palette font, the
     `seen` set (one finding per value), the count words.
   - `report()` with `job.c11.unchecked` / `.listed`: the right section, and
     `strict` fails on the unchecked one.
2. **Black-box**: in `tests/node/flow-next.test.ts` (or `ui.test.ts`), the
   `design-system` step for each state, and `gsdt-ui design` in a fresh repo
   (the stub has `style:` and `style_page:`; the next run says "no chosen
   style").
3. **A walk test** for C11 in `tests/node/ui-browser.test.ts`: a job whose
   step reveals a color that is not on the style page → one C11 finding for
   that job, with `(step N)` in its target. Add a fixture page if needed.
4. **Goldens**. Run these, regenerate only what changed for an expected
   reason, and read `git diff tests/golden`: `p3-flow-next`, `p3-guard`,
   `p4-ui`, `p4-ui-command`, `p5-doctor`, `p5-guard-env`, `p8-init`,
   `p15-reserved` and `tests/node/` `flow-next`, `ui`, `worktree-guard`,
   `doctor`. Expected reasons: the stub text, the step text, the guard text,
   the doctor wording for the new states. Anything else is a bug.
5. **Skills** (then `tests/ts/p5-doctor.test.ts`: its goldens hold each
   skill's sha1).
   - `skills/gsdt-ux/SKILL.md`: a section for the design-system step. How to
     make three options that really differ (vary the axes: color mood, type
     personality, density and spacing, shape and corners, depth); one sample
     screen, the product's main job, real words; each from a real system;
     chosen fonts; look at 375 and 1440; a mix is a new option. What the
     style page holds (every color, the type scale, spacing, radius, shadow;
     buttons, inputs and their error state, cards, a list or table row, an
     empty state, a message). What C11 does and does not read, and that a
     waiver needs the user's yes.
   - `skills/gsdt-flow/SKILL.md`: the `design-system` row of the step table,
     and the "human stop points" line (the user picks the style).
   - Skills stay provider-neutral: no literal `Skill()` calls.
6. **Rules text** (`src/rules-text.ts`): `RULES_RESERVED_DESIGN` says the
   user picks one of three built style options and the phase builds a style
   page. One short sentence in `RULES_SCREENS` on C11 is enough. The hook
   output must stay small: `tests/ts/p15-reserved.test.ts` asserts < 8000
   bytes and `tests/node/providers.test.ts` asserts < 6000 for a seeded repo.
7. **Docs**: `docs/features.md` (the design system row, the checks row, the
   waive row), `docs/plan-ui-check.md` or wherever C1–C10 are listed for
   users, `docs/command-order.html` (the design-system line), the LAYOUT
   template comment in `src/ui.ts` only if it lists the waivable checks,
   `README.md` if it lists the checks, `CLAUDE.md` (the `src/ui.ts` and
   `src/ui-check.ts` bullets, the test table: `p16-style`), and
   `CHANGELOG.md`: a new `## 0.18.0` section above `## 0.17.0`.
8. **Doctor warns when a project with screens has no design system** (asked
   by the owner after the first seven).
   - T080 becomes a warning (`this.warn`: ⚠ with its fix, in `--json` under
     `warnings`, exit status unchanged, never in `--fix`) with
     `ui_gates = warn`; it stays a finding with `strict`; `off`: nothing.
   - "Has screens" is wider for this one line: `uiProjectScreens` in
     `src/ui.ts` says why, first match wins: a phase with screens
     (`uiHasScreens`), `ui_gates` set to `warn` or `strict` in `.gsd.conf`,
     or a UI framework as a dependency key in a `package.json` (root,
     `apps/*`, `packages/*`) or `sdk: flutter` in `pubspec.yaml`.
     `uiHasScreens` and `uiStack` stay as they are; the rest of doctor's UI
     section keeps `uiHasScreens`.
   - The message says what is open (`uiDesignWhat`); the fix names the
     command: `gsdt-start -n "Design system"` (+ `--ticket <id>` with a
     tracker) in the main checkout, `gsdt-flow-next <N>` in a phase worktree,
     else `gsdt-ui design`.
   - Tests: `p16-style` (`uiProjectScreens`), `tests/node/ui.test.ts` (cases
     a–h), `tests/node/doctor-all.test.ts` (the warning on the repo's row),
     `p5-doctor` goldens. Docs: `features.md`, the `gsdt-doctor` skill,
     `CLAUDE.md`, `CHANGELOG.md`.

## How to check

```sh
npx tsc --noEmit
node --test tests/ts/p16-style.test.ts
node --test --test-name-pattern='the workflow still runs every node test' tests/ts/p2-planning.test.ts
GSD_PLAYWRIGHT_ROOT=/Users/siminds-ops/.nvm/versions/node/v24.22.1/lib node --test tests/node/ui-browser.test.ts
GSD_TEST_MAX_FAILS=5 node --test tests/ts/p3-*.test.ts tests/ts/p4-*.test.ts tests/ts/p5-*.test.ts tests/ts/p8-init.test.ts tests/ts/p15-*.test.ts \
  tests/node/flow-next.test.ts tests/node/ui.test.ts tests/node/worktree-guard.test.ts tests/node/doctor.test.ts tests/node/doctor-all.test.ts tests/node/providers.test.ts tests/node/commands.test.ts
```

Rules that bit before:

- A new `tests/ts/pNN-` number needs a line in `tests/shards.json`, or the
  release run fails.
- Any edit under `skills/` changes the `p5-doctor` goldens.
- A test that runs `gsdt-init` in a terminal passes `--ui` or `--no-ui`.
- A regenerated golden is read with `git diff` before it is committed.
- Tests never touch the real `~/.claude`, `~/.codex`, `~/.config` or the
  global npm prefix.

## Not part of this

Merging to `main` and releasing 0.18.0 wait for the owner's yes.
