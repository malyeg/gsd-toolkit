# Phase 7: Open-network approvals — Specification

**Created:** 2026-12-06
**Ambiguity score:** 0.12 (gate: ≤ 0.20)
**Requirements:** 2 locked

## Goal

A member can get an approval for a provider outside the network, and the reserve it holds is released only when the claim is paid.

## Background

Today an approval is only for network providers (src/approvals/approve.ts:41). The reserve is released at the first use.

## Requirements

1. **Open approval**: an approval can name a provider outside the network.
   - Current: only network providers can be named
   - Target: any provider with a licence number can be named
   - Acceptance: an approval for an out-of-network provider is created and shown to the member

2. **Hold the reserve**: the reserve stays held until the claim is paid.
   - Current: released at the first use
   - Target: released when the claim is paid, or when the approval expires
   - Acceptance: 1000 held, 200 used → 1000 still held until the claim is paid

## Boundaries

**In scope:**
- Out-of-network approvals and their reserve

**Out of scope:**
- Refunds — a later phase

## Constraints

The regulator's rule on reserves applies.

## Acceptance Criteria

- [ ] An approval names an out-of-network provider
- [ ] A reserve of 1000 with 200 used stays 1000 held until the claim is paid
- [ ] An expired approval releases its reserve

## Edge Coverage

**Coverage:** 2/2 applicable edges resolved · 0 unresolved

| Category | Requirement | Status | Resolution / Reason |
|----------|-------------|--------|---------------------|
| partial use | R2 | ✅ covered | Acceptance criterion 2 |
| expiry | R2 | 🧪 backstop | test: an expired approval releases its reserve |

## Prohibitions (must-NOT)

**Coverage:** 0/1 applicable prohibitions resolved · 1 unresolved

| Prohibition (must-NOT statement) | Requirement | Status | Verification / Reason |
|----------------------------------|-------------|--------|------------------------|
| MUST NOT release a reserve before the claim is paid | R2 | ⚠ UNRESOLVED | test |

## The rules this feature touches

| Rule | Where | What happens to it |
|---|---|---|
| A reserve is released at the first use | src/approvals/reserve.ts:88 | replaced by R2 |

## Guesses

- GUESS: the licence number is the provider's id (rests on src/providers/model.ts:12).

## Decisions only the owner can make

1. Does an out-of-network approval need a second sign-off? a) yes b) no — I recommend a): money leaves the network.
