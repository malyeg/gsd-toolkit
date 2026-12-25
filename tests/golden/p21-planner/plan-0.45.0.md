---
phase: 02-discounts
plan: "01"
type: execute
wave: 1
depends_on: []
files_modified: [app/prices.py, tests/test_discount.py, README.md]
autonomous: true
requirements: [DISC-01, DISC-02]
must_haves:
  truths:
    - "A clerk who gives 10% off 50.00 sees 45.00."
    - "D-01: Round half up."
    - "EDGE#1: zero price: EX-2"
    - statement: "huge price: a price of ten million"
      verification: backstop
  artifacts:
    - path: app/prices.py
      provides: "the discount() rule"
    - path: tests/test_discount.py
      provides: "the worked examples"
    - path: README.md
      provides: "x"
  key_links:
    - from: app/report.py
      to: app/prices.py
      via: "price()"
  prohibitions:
    - statement: "Must not change the stored price"
      status: resolved
      verification: test
---

<objective>
A clerk gives a discount and sees the new price.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/phases/02-discounts/02-SPEC.md
@.planning/phases/02-discounts/02-CONTEXT.md
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: Give a discount</name>
  <files>app/prices.py, tests/test_discount.py</files>
  <read_first>app/prices.py, app/report.py</read_first>
  <behavior>Write these tests first and see them fail for this reason: test_ten_percent_off fails: discount() does not exist yet</behavior>
  <action>Add discount(price_cents, percent) to app/prices.py. It takes whole cents, rounds half up and never returns less than 0. Leave price() as it is.</action>
  <verify>
    <automated>python -m pytest tests/test_discount.py</automated>
    <fails_when>non-zero exit, or "no tests ran"</fails_when>
  </verify>
  <acceptance_criteria>
    - discount(5000, 10) is 4500
  </acceptance_criteria>
  <done>Every criterion above holds and the checks pass.</done>
</task>

<task type="auto">
  <name>Task 2: Words</name>
  <files>README.md</files>
  <read_first>.planning/PROJECT.md</read_first>
  <action>Write down in the readme what the clerk can do now and what stays as it was before.</action>
  <verify>
    <automated>grep -q Rebate README.md</automated>
    <fails_when>exit code 1</fails_when>
  </verify>
  <acceptance_criteria>
    - the words are there
  </acceptance_criteria>
  <done>Every criterion above holds and the checks pass.</done>
</task>

</tasks>

## What this plan proves

| ID | Expected | Proved by | Task |
|---|---|---|---|
| DISC-01 | A clerk gives 10% off. | test_ten_percent_off | 1 |
| DISC-02 | A discount never goes below zero. | test_ten_percent_off | 1 |
| EX-1 | Ada gives 10% off 50.00 and sees 45.00 — not: 40.00 | test_ten_percent_off | 1 |
| EX-2 | Ben gives 10% off 0.00 and sees 0.00 — not: an error | test_ten_percent_off | 1 |
| D-01 | Round half up. | test_ten_percent_off | 1 |
| AC#1 | The new price shows at once. | test_ten_percent_off; check_readme | 1, 2 |
| EDGE#1 | zero price: EX-2 | test_ten_percent_off | 1 |
| EDGE#2 | huge price: a price of ten million | test_ten_percent_off | 1 |
| NOT#1 | Must not change the stored price | test_ten_percent_off | 1 |

## Every proof

| Task | Test or check | Starts from | Must see | IDs |
|---|---|---|---|---|
| 1 | test_ten_percent_off | a price of 5000 cents, 10 percent | discount() returns 4500 | DISC-01, DISC-02, EX-1, EX-2, D-01, AC#1, EDGE#1, EDGE#2, NOT#1 |
| 2 | check_readme | the file | the word Rebate | AC#1 |

## Risks found in the code

| ID | Finding | Where | Handled by |
|---|---|---|---|
| R1 | the report calls price() | app/report.py:1 | no task: price() keeps its signature and its result |

## Out of scope

- coupons

## Artifacts this phase produces

- tests/test_discount.py
- README.md
- discount(price_cents, percent)

<threat_model>
## Trust Boundaries

| Boundary | Description |
|---|---|
| clerk input | crossed at discount() |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|---|---|---|---|---|---|
| T-02-01 | Tampering | discount() | medium | mitigate | refuse a percent outside 0 to 100 (Task 1) |
| T-02-SC | Tampering | package installs | low | accept | this plan adds no package |
</threat_model>

<verification>
- `python -m pytest tests/test_discount.py`
- `grep -q Rebate README.md`
</verification>

<success_criteria>
- A clerk who gives 10% off 50.00 sees 45.00.
</success_criteria>

<output>
Create `.planning/phases/02-discounts/02-01-SUMMARY.md` when done.
</output>
