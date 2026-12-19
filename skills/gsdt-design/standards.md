# UX and UI design standards

Use this reference when choosing a pattern, reviewing a sketch or auditing a
working interface. Apply it to the actual user's jobs and the project's
approved design system in `.planning/design/DESIGN.md`. The operational
steps and finding format live in [gsdt-ux](../gsdt-ux/parts.md).

WCAG 2.2 is a formal web accessibility standard. The remaining guidance is a
set of design heuristics and platform conventions. Numerical suggestions for
form length, breakpoints, spacing, density and response time are starting
points to test with users. Document the reason for departing from a
heuristic, and verify the relevant accessibility requirements independently.

## Interaction and usability

| Principle | Apply it | Test it |
|---|---|---|
| Clear purpose | Put the user's primary task and its next action in view. Use domain words and concrete verbs. | Give a person a realistic goal, without telling them which control to use. Can they start and finish unaided? |
| Consistency | Use the same terminology, control behavior and action placement for equivalent jobs. | Compare two similar screens and their open, empty, error and saved states. |
| Context and recognition | Keep relevant information visible, remember useful choices and use sensible defaults when safe. | Leave a filtered list, edit an item and return. Are the filter, page, scroll and selection preserved where meaningful? |
| Control and recovery | Enable safe cancellation, undo, retry and returning to work. Confirm high-impact actions when recovery is costly or unavailable. | Cancel an edit, navigate away with unsaved data, retry a failed save and undo a reversible action. |
| Feedback | Indicate pending work, then expose the actual success, partial success or failure. Prevent duplicate submissions. | Throttle the network, click twice, and simulate failure. Verify the visible state and stored result. |
| Efficient repeat use | Reduce redundant input and interaction. Support keyboard use and established shortcuts for frequent jobs. | Complete three consecutive jobs with realistic data. Inspect unnecessary clicks, scrolling and repeated typing. |

See [Nielsen's usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)
and [Apple design principles](https://developer.apple.com/design/human-interface-guidelines/design-principles).

## Forms and task surfaces

Choose the surface by task complexity, context, frequency and device. Field
counts below are toolkit heuristics. Existing platform conventions and user
research can justify a different pattern.

| Surface | Good fit | Example and check |
|---|---|---|
| Inline | A simple change to one value, with nearby context and little disruption to layout | Rename a row in place. Escape cancels, and save keeps the surrounding list stable. |
| Dialog | A brief, focused edit or important decision with a clear return to its origin | Edit an item's name, status and date. Test near the bottom of a long list, then return to that item. |
| Nonmodal side panel | Rapid inspection and editing across items, with the parent list still usable | Review several order records. Selecting another record replaces the detail safely and preserves list position. |
| Full page | A complex, long-lived, linkable or cross-referenced task | Configure billing or edit a multi-section record. Support revisiting and meaningful navigation. |
| Steps | A deliberate sequence where answers influence subsequent questions or the user benefits from staged decisions | Complete a first-time application and return to earlier answers without retyping. For frequent entry, compare against a single well-grouped form. |

On compact screens use a full-screen surface for a dialog or panel when the
task needs the available space. A short confirmation can remain a small
dialog. Name each dialog, place focus appropriately inside modal dialogs,
contain the modal tab sequence, allow a standard dismissal and return focus
to the invoking control or a logical successor. Ensure scrollable content,
sticky actions and the on-screen keyboard work together. Keep the parent's
state on dismissal. Use a clear close or cancel affordance and avoid chains
of blocking dialogs unless the task genuinely requires them.
[Apple modality](https://developer.apple.com/design/human-interface-guidelines/modality),
[Fluent dialogs](https://fluent2.microsoft.design/components/web/react/core/dialog/usage),
[WAI-ARIA modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).

### Inputs, completion and recovery

- Keep visible field labels and associate instructions and errors with their
  fields. Group related questions, indicate required information, and use a
  readable input width. Let input hints explain format when needed.
- Use native or proven accessible elements. Radios make a short list of
  exclusive choices visible, checkboxes allow independent choices, searchable
  selection helps with long or unfamiliar lists, and immediate switches work
  for independent settings. Dates may need both typed entry and a picker.
- Retain valid answers and the invalid value for correction. Normalize harmless
  formatting where interpretation is unambiguous. Default to validation on
  submission, or after a completed field when timely feedback is helpful.
  Validate while typing only when the benefit is clear, such as a character
  limit. Test keyboard and screen-reader feedback.
- Put a specific error near its cause and provide an accessible summary for
  long forms with multiple errors. Example: "Choose a date on or after
  19 December." For a service outage or permission issue, explain the actual
  situation and provide a reachable next step.
- With failed or uncertain saves, preserve input, distinguish unsaved from
  saved content, and offer a safe retry. Handle conflicts and expired
  sessions. Give explicit confirmation for consequential submissions, or a
  review and correction opportunity before committing.
- For a reversible deletion, show what changed and make undo easy. For a
  permanent or high-impact deletion, identify the affected record, explain
  the consequence and offer an explicit cancel action. Accessible feedback
  must persist long enough for someone to discover and act on it.
- Keep disabled action explanations close to the control. Form commit actions
  should be explicit. Autosave should expose pending, saved and failed states.

See [GOV.UK validation pattern](https://design-system.service.gov.uk/patterns/validation/),
[NN/g error messages](https://www.nngroup.com/articles/error-message-guidelines/),
[Apple alerts](https://developer.apple.com/design/human-interface-guidelines/alerts).

## Visual quality and density

Review the whole composition and then its components. Visual polish is
observable through consistency and readability.

| Dimension | Look for | Practical test |
|---|---|---|
| Hierarchy | Importance reflected by size, weight, position and contrast. Primary action easy to distinguish. | Blur or squint at the screen. Does the intended reading path emerge? |
| Alignment and rhythm | Shared edges, predictable spacing within groups, larger gaps between groups and purposeful grid use. | Compare labels, controls, rows and headings against a common alignment. |
| Typography | Legible type, discernible heading levels, readable line lengths and consistent numeric formatting. | Read at actual size, enlarged and with long translated content. |
| Color and semantic states | A restrained palette, consistent action and status treatments, text or icons alongside color-coded meaning. | Inspect the selected, disabled, hover, focus, success and error states, including grayscale. |
| Density | Enough information for the task and sufficient room to read, scan and act. Use compact desktop rows for experienced operators when appropriate. | At common laptop height, count useful visible rows and evaluate target separation and row identification. Compare with a touch layout. |
| Content | Labels, imagery and decoration serve the task or established brand. Empty space reinforces groups. | Remove a questionable badge, illustration or border and assess comprehension. |

Design system tokens for type, color, radius, elevation and spacing keep
these decisions consistent. A 4- or 8-unit spacing ramp is one established
example. Its values may vary by device and project.
[NN/g visual design principles](https://www.nngroup.com/articles/principles-visual-design/),
[Fluent layout](https://fluent2.microsoft.design/layout).

Use a table when users need to compare values across columns. Offer sorting,
filtering and predictable pagination when locating records matters. Make
numeric columns easy to scan, and align repeated content appropriately.
On phones, adapt to readable list summaries when that still supports the
job. Preserve table semantics and horizontal scrolling when rows and
columns themselves are essential to comparison. Avoid hiding important
operations behind hover, or putting all rows in individually oversized cards.
List-detail, feed and supporting pane layouts are examples of adapting
content and navigation to available space.
[Material adaptive layout examples](https://m3.material.io/foundations/layout/canonical-examples/overview).

## Accessibility and internationalization

Use [WCAG 2.2](https://www.w3.org/TR/WCAG22/) as the formal reference. When
targeting AA, all applicable Level A and AA criteria apply. These selected
checks are particularly relevant in a UI audit. Consult the linked criteria
for definitions, thresholds and exceptions.

| WCAG 2.2 criteria | Practical test |
|---|---|
| [1.4.3 Contrast (Minimum)](https://www.w3.org/TR/WCAG22/#contrast-minimum), [1.4.11 Non-text Contrast](https://www.w3.org/TR/WCAG22/#non-text-contrast) (AA) | Measure text (4.5:1 normally, 3:1 for large text) and relevant control boundaries and graphical indicators (3:1), subject to criterion exceptions. |
| [1.4.1 Use of Color](https://www.w3.org/TR/WCAG22/#use-of-color) (A) | Identify errors, selections, relationships and status without relying solely on hue. |
| [1.4.4 Resize Text](https://www.w3.org/TR/WCAG22/#resize-text), [1.4.10 Reflow](https://www.w3.org/TR/WCAG22/#reflow) (AA) | Enlarge text to 200%, and inspect equivalent 320 CSS px width for vertically scrolling content. Preserve all content and actions. Two-dimensional content has stated reflow exceptions. |
| [2.1.1 Keyboard](https://www.w3.org/TR/WCAG22/#keyboard), [2.1.2 No Keyboard Trap](https://www.w3.org/TR/WCAG22/#no-keyboard-trap) (A), [2.4.7 Focus Visible](https://www.w3.org/TR/WCAG22/#focus-visible), [2.4.11 Focus Not Obscured (Minimum)](https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum) (AA) | Complete the task with keyboard only. Verify focus and escape routes, especially under sticky headers, footers and overlays. |
| [2.5.7 Dragging Movements](https://www.w3.org/TR/WCAG22/#dragging-movements), [2.5.8 Target Size (Minimum)](https://www.w3.org/TR/WCAG22/#target-size-minimum) (AA) | Provide an alternative single-pointer operation for dragging when required, and check 24 by 24 CSS px targets or specified exceptions such as adequate spacing. Prefer larger touch targets in touch workflows. |
| [3.3.1 Error Identification](https://www.w3.org/TR/WCAG22/#error-identification), [3.3.2 Labels or Instructions](https://www.w3.org/TR/WCAG22/#labels-or-instructions), [3.3.7 Redundant Entry](https://www.w3.org/TR/WCAG22/#redundant-entry) (A), [3.3.3 Error Suggestion](https://www.w3.org/TR/WCAG22/#error-suggestion), [3.3.4 Error Prevention](https://www.w3.org/TR/WCAG22/#error-prevention-legal-financial-data) (AA) | Check comprehensible validation, corrective guidance, reuse of information already supplied and required safeguards for covered consequential submissions. |
| [4.1.2 Name, Role, Value](https://www.w3.org/TR/WCAG22/#name-role-value) (A), [4.1.3 Status Messages](https://www.w3.org/TR/WCAG22/#status-messages) (AA) | Inspect accessibility semantics and verify status announcements using assistive technology. |

Also check semantic landmarks, headings, table headers, meaningful image
alternatives and text spacing. Run automated checks and complete key jobs
with keyboard and a screen reader. A passing screenshot or automated
scanner alone does not establish conformance.

### Right-to-left (RTL) and locale

Set the document's language and direction semantically, for example
`<html lang="ar" dir="rtl">`. Use logical spacing and alignment, isolate
dynamic mixed-direction text with `bdi` or appropriate `dir` markup,
and test Latin identifiers, telephone numbers and Arabic names together.
Mirror directional navigation and appropriate spatial affordances according
to platform convention. Keep a number or identifier readable in its own
direction. Check local date, time, currency and number formats.
[W3C direction and markup guidance](https://www.w3.org/International/questions/qa-html-dir.en.html),
[W3C internationalization tips](https://www.w3.org/International/quicktips/).

Practical test: switch an actual populated list from English to Arabic,
open its edit form, traverse with the keyboard, select a date, save, and
confirm that numbers, strings, inline errors and calendar navigation remain
meaningful. Repeat with long labels and at small widths.

## Audit with realistic conditions

Use safe fictional data representing the project's actual schema. Check an
empty account, typical volumes, a crowded list, boundary values, missing
optional fields, long titles, multiline names and mixed languages. Include
different statuses and permissions when these exist. Walk the complete job
from its normal entry point through completion and recovery.

- Inspect both default toolkit viewports (375 and 1440 CSS px), then a
  narrow 320 CSS px reflow case and an intermediate width that stresses
  wrapping. Inspect useful viewport heights, overlays and mobile keyboard
  behavior.
- Open an item near the bottom of a sorted or filtered list. Cancel, reopen
  and save. Verify the correct row, returned focus, selection, filters,
  scroll position and result message. Refresh to check persistence.
- Switch tasks with an unsaved draft, then return. Inspect expected
  preservation or a clear decision about discarding changes.
- Test slow, failed and retried requests, stale records, and no-results
  searches. Check loading, empty, error and retry states.
- Open each supported calendar view with representative events. Verify
  consistent dates, time zones and labels, chosen day and navigation.
- Use keyboard, zoom, screen reader, touch and supported RTL layouts.
  Capture the visible symptom and reproducible steps for each finding.

## Reusable anti-patterns

| Symptom | Better pattern |
|---|---|
| Editing a low row opens a form far below the list | Inline field or focused dialog adjacent in context, with return to the selected item. |
| Every action has equal visual weight | Emphasize the most probable next action for the current job. Group related secondary actions. |
| Validation clears the form or flashes a disappearing error | Keep the inputs, present a persistent corrective message and permit retry. |
| A gray Save control gives no clue why | Explain the unmet prerequisite or allow submission to reveal the relevant errors. |
| Mobile overlay hides its footer beneath the keyboard | Adapt the surface to viewport and safe areas, keeping actions reachable through scrolling. |
| Spacious mockup works with three rows but real records overwhelm it | Rework hierarchy, search, filters, pagination and density using representative content. |
| Repeated cards, dividers and decorative badges compete with important data | Group by meaningful relationships and use consistent hierarchy, spacing and surface treatment. |
| A success toast appears although the write failed | Reflect actual request outcome and provide a durable result or recovery path. |

An audit finding should include the page or job, relevant condition, observed
behavior, its effect on the user and the desired outcome or concrete fix.
Record the applicable WCAG criterion for an accessibility violation and cite
the heuristic or platform pattern for design findings. Distinguish direct
observations from conclusions requiring user research.
