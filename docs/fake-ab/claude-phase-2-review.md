## 02-01

**Summary.** The second Vite entry and the division between unit tests and browser tests fit the existing project. The main issue is that the style page calculates contrast from a color string whose spelling changes during the production build. That matters because preview is where the owner reviews the page.

**Strengths**

- The plan preserves the worktree’s port configuration and tests the built page. The entry-layer rule permits imports from `ui` and `styles`, and `test:e2e` rebuilds before Playwright starts a fresh preview server. A successful page-load test therefore exercises the shipping HTML, CSS, and entry module together. [02-01-PLAN.md:257](.planning/phases/02-design-system/02-01-PLAN.md#L257) · [tools/layers.ts:190](tools/layers.ts#L190) · [package.json:17](package.json#L17) · [playwright.config.ts:15](playwright.config.ts#L15)
- The three style options exist in the sketch, and its README records who chose Calm, when, and under which owner instruction. The proposed fidelity test has a real design decision to protect. [Sketch HTML:134](.planning/sketches/001-style/index.html#L134) · [Sketch README:29](.planning/sketches/001-style/README.md#L29) · [DESIGN.md:22](.planning/design/DESIGN.md#L22)

**Concerns**

- **HIGH — Preview can display incorrect contrast ratios.** I ran the installed CSS minifier in memory on the actual design colors. It shortened both white tokens from `#ffffff` to `#fff`. The style page reads the custom-property string, and the research helper decodes it as six hex digits. With that helper, `#fff` becomes RGB `(0, 15, 255)`. The source-token test can pass while the built page reports the wrong ratio for muted text on white. [DESIGN.md:45](.planning/design/DESIGN.md#L45) · [02-01-PLAN.md:256](.planning/phases/02-design-system/02-01-PLAN.md#L256) · [02-RESEARCH.md:426](.planning/phases/02-design-system/02-RESEARCH.md#L426) · [installed Vite minifier:32025](node_modules/vite/dist/node/chunks/node.js#L32025)
- **MEDIUM — Two CSS guards can pass despite the condition they are meant to catch.** Masking string contents before checking URLs erases an ordinary quoted `url("https://…")`. The outline rule also accepts a replacement anywhere in the file, so a ring on one control can excuse removal on another. The existing base-style test only checks `base.css` for `@import`. [02-01-PLAN.md:308](.planning/phases/02-design-system/02-01-PLAN.md#L308) · [src/styles/styles.test.ts:12](src/styles/styles.test.ts#L12)
- **LOW — The digit-width check can pass without measuring digits.** The plan makes both specimen spans block-level. Their element boxes can have equal widths simply because they fill the same card. [02-01-PLAN.md:348](.planning/phases/02-design-system/02-01-PLAN.md#L348) · [02-UI-SPEC.md:156](.planning/phases/02-design-system/02-UI-SPEC.md#L156)

**Suggestions**

- Normalize three- and six-digit hex before computing luminance, or read the swatch’s computed RGB channels. Keep `6.33:1` for muted text on white as a built-preview assertion. Add a quoted-URL fixture and a fixture with two controls where only one has a replacement ring. Measure the digit strings with DOM `Range` rectangles. [02-01-PLAN.md:258](.planning/phases/02-design-system/02-01-PLAN.md#L258) · [02-01-PLAN.md:349](.planning/phases/02-design-system/02-01-PLAN.md#L349)

**Risk assessment — MEDIUM.** The build discrepancy is reproducible and affects a central deliverable. The fix is localized, and the planned preview assertion gives it a clear acceptance test.

## 02-02

**Summary.** Native radios and labeled text fields are sound choices. The biggest accessibility risk is the checked radio’s focus ring. Its computed CSS can satisfy every proposed assertion while the keyboard user sees no ring.

**Strengths**

- The text field uses `.value` for input and `textContent` for labels and errors. Its test checks both the `aria-describedby` target and whether markup-looking text creates an element. The chooser uses one native radio group per sample, and the arrow-key test inspects the browser’s checked state. These mechanisms build directly on the existing jsdom pattern. [02-02-PLAN.md:166](.planning/phases/02-design-system/02-02-PLAN.md#L166) · [02-02-PLAN.md:207](.planning/phases/02-design-system/02-02-PLAN.md#L207) · [src/ui/layer.test.ts:1](src/ui/layer.test.ts#L1)

**Concerns**

- **HIGH — The focused, checked option can have a 1:1 ring.** The plan fills the label with `--color-accent` and outlines its inner text span with that same accent. Where the outline lies inside the label, both sides are `#4338ca`. EX-11 checks the declared color, width, style, and offset, so it can pass on an invisible ring. The spec requires 3:1 against the adjacent surface. [02-02-PLAN.md:209](.planning/phases/02-design-system/02-02-PLAN.md#L209) · [02-02-PLAN.md:211](.planning/phases/02-design-system/02-02-PLAN.md#L211) · [DESIGN.md:50](.planning/design/DESIGN.md#L50) · [02-SPEC.md:23](.planning/phases/02-design-system/02-SPEC.md#L23)
- **HIGH — The implementation and approved layout have opposite pass conditions.** At 320px and 200% text, the approved UI spec requires two rows of two. EX-10 in the plan requires four rows of one. The research gives a credible reason to stack, but the approval record still points to the two-column contract. An executor and an acceptance reviewer can follow their instructions and reach opposite verdicts. [02-UI-SPEC.md:190](.planning/phases/02-design-system/02-UI-SPEC.md#L190) · [02-UI-AGREED.md:7](.planning/phases/02-design-system/02-UI-AGREED.md#L7) · [02-RESEARCH.md:276](.planning/phases/02-design-system/02-RESEARCH.md#L276) · [02-02-PLAN.md:211](.planning/phases/02-design-system/02-02-PLAN.md#L211)
- **MEDIUM — The grayscale test can fail before taking its first useful picture.** It measures a below-the-fold option and immediately passes that rectangle to `page.screenshot`. The chooser follows the token sections and the field demos. The installed Playwright trims an ordinary page clip to the viewport and rejects an empty intersection. Clicking the second choice can also scroll the page after the first rectangle was recorded. [02-LAYOUT.md:57](.planning/phases/02-design-system/02-LAYOUT.md#L57) · [02-02-PLAN.md:211](.planning/phases/02-design-system/02-02-PLAN.md#L211) · [Playwright clip handling:23665](node_modules/playwright-core/lib/coreBundle.js#L23665) · [Playwright viewport capture:23751](node_modules/playwright-core/lib/coreBundle.js#L23751)

**Suggestions**

- Draw the focus indicator around the segment against the track, then capture enough surrounding pixels to verify the painted ring. Record the agreed large-text layout in the acceptance contract before execution. For EX-7, scroll the chooser into view first and capture the same stable region in both states. [02-UI-SPEC.md:132](.planning/phases/02-design-system/02-UI-SPEC.md#L132) · [02-02-PLAN.md:211](.planning/phases/02-design-system/02-02-PLAN.md#L211)

**Risk assessment — HIGH.** Keyboard focus is an explicit acceptance criterion, and the layout discrepancy affects the owner’s visual sign-off. Both warrant resolution before building the chooser.

## 02-03

**Summary.** The result-state API covers the intended static examples cleanly. The unresolved product decision is what should happen to the most important number when the diner enlarges text.

**Strengths**

- The figures, prompt, and hidden states have distinct render paths. The invalid example checks that the error belongs to the Bill input and that the result area has no figures, note, or children. The exact-split example also checks that the note element is absent. Those assertions exercise the states Phase 3 will reuse while keeping money math outside this phase. [02-03-PLAN.md:137](.planning/phases/02-design-system/02-03-PLAN.md#L137) · [02-03-PLAN.md:177](.planning/phases/02-design-system/02-03-PLAN.md#L177) · [02-SPEC.md:63](.planning/phases/02-design-system/02-SPEC.md#L63)

**Concerns**

- **HIGH — Enlarging text can make “Each pays” smaller.** The repository’s prototype measured **27.2px at default text and 24.7px at 200%** on the same 320px viewport. The card-width cap applies to short answers such as `5.01` as well as `2,000,000.00`. The proposed large-text test permits a tie with Tip and Total, and the default-size test excludes the type specimen entirely. A pass therefore does not establish the approved hierarchy, which says even the specimen must never exceed “Each pays.” [02-RESEARCH.md:386](.planning/phases/02-design-system/02-RESEARCH.md#L386) · [02-03-PLAN.md:139](.planning/phases/02-design-system/02-03-PLAN.md#L139) · [02-03-PLAN.md:141](.planning/phases/02-design-system/02-03-PLAN.md#L141) · [02-UI-SPEC.md:84](.planning/phases/02-design-system/02-UI-SPEC.md#L84)
- **MEDIUM — The tuning instruction contradicts acceptance.** Task 1 permits changing `13cqi` when browser measurements warrant it. Its acceptance command requires the literal `13cqi` twice. A successful fit adjustment can fail that command. [02-03-PLAN.md:139](.planning/phases/02-design-system/02-03-PLAN.md#L139) · [02-03-PLAN.md:153](.planning/phases/02-design-system/02-03-PLAN.md#L153)

**Suggestions**

- Test a short answer and the maximum-width answer at both text sizes. Give figures the full available row before reducing type, and preserve enlargement for short answers. If the maximum value needs an exception, specify its hierarchy explicitly and test the specimen against it. Replace the literal `13cqi` acceptance check with the measured fit and the final documentation-agreement check. [02-SPEC.md:56](.planning/phases/02-design-system/02-SPEC.md#L56) · [02-04-PLAN.md:247](.planning/phases/02-design-system/02-04-PLAN.md#L247)

**Risk assessment — HIGH.** The measurements already show a regression for the person who requests larger text, on the figure the app exists to communicate.

## 02-04

**Summary.** The final wave is the right place to check the assembled page. The native stepper is well specified. The remaining gaps concern the viewport used for acceptance and what the final test report proves.

**Strengths**

- The stepper test checks native `disabled`, counts click events, and attempts focus at both limits. That is materially stronger than checking that the displayed count stays still, because the static sample has no increment handler in the first place. The plan also preserves the original home-page smoke test. [02-04-PLAN.md:172](.planning/phases/02-design-system/02-04-PLAN.md#L172) · [02-04-PLAN.md:176](.planning/phases/02-design-system/02-04-PLAN.md#L176) · [e2e/smoke.spec.ts:11](e2e/smoke.spec.ts#L11)

**Concerns**

- **MEDIUM — Page-wide tap size and focus are measured at the wrong default width for the acceptance claim.** The Playwright project defaults to 375px. The stepper layout test explicitly switches to 320px, but the all-controls EX-5 and R4 instructions do not. At the narrow width, EX-9 also skips inputs, so it cannot establish a 44px input width. The research explicitly assigns EX-5 to 320px. [playwright.config.ts:12](playwright.config.ts#L12) · [02-04-PLAN.md:213](.planning/phases/02-design-system/02-04-PLAN.md#L213) · [02-01-PLAN.md:258](.planning/phases/02-design-system/02-01-PLAN.md#L258) · [02-RESEARCH.md:585](.planning/phases/02-design-system/02-RESEARCH.md#L585)
- **MEDIUM — An example title in the log does not prove that example passed.** The final gate checks exit status, searches for `N skipped`, and greps for each `EX-N:`. The configured verbose Vitest reporter prints test names and reports `todo` separately from `skipped`. A required test converted to `todo` can retain its title and escape that check. EX-6, EX-11, and EX-12 also have multiple assertions across runners, so one matching title cannot identify which check ran. [02-04-PLAN.md:254](.planning/phases/02-design-system/02-04-PLAN.md#L254) · [vite.config.ts:16](vite.config.ts#L16) · [installed Vitest reporter:8733](node_modules/vitest/dist/chunks/cli-api.9v9AxcPO.js#L8733) · [installed Vitest summary:8740](node_modules/vitest/dist/chunks/cli-api.9v9AxcPO.js#L8740)

**Suggestions**

- Run the page-wide tap-size and keyboard tests at an explicit 320px, including the stacked stepper at 200% text. For the final gate, check structured results by runner, file, and full test name, and require a passed status for each required case. A deliberate `todo` on one named example should make the gate fail. [02-04-PLAN.md:213](.planning/phases/02-design-system/02-04-PLAN.md#L213) · [02-04-PLAN.md:248](.planning/phases/02-design-system/02-04-PLAN.md#L248)

**Risk assessment — MEDIUM.** The stepper fits the phase boundary. The final gate needs stronger evidence before its result can support the claim that every required example passed on the narrow phone.

**Overall recommendation.** Revise before execution. Keep the four-wave order and the native component architecture. Resolve the selected-radio focus treatment, the large-text chooser layout, and the “Each pays” sizing contract first. This was a source and plan review. I reproduced the minifier behavior in memory. The Phase 2 components and browser tests are planned deliverables, so their execution remains unverified.
