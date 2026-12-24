# QOJ Contest Matching Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the flat-title QOJ matcher with precision-first, version-aware official-identity matching and one unified likelihood-ordered fuzzy fallback list.

**Architecture:** Keep matching server-side in `assets/contest-linker.js`. QOJ rows keep all titles per `(id, version)`; titles split into official and series claims; only a unique official-claim strong match becomes `best`; every other relevant candidate is a `fallback` ordered by deterministic likelihood. The app renders one recommended row and one “模糊结果（需人工确认）” group, with no “其他赛季” state.

**Tech Stack:** Node.js 18+, vanilla browser JS in `assets/app.js`, `node:assert` test scripts.

**Spec:** `docs/superpowers/specs/2026-12-24-qoj-contest-matching-design.md`

## Global Constraints

- `resolve(input, list, limit)` returns `{status, best, fallbacks}`; no `recommended`/`alternativeOnly`/score fields.
- `status` is `matched | ambiguous | weak | none`; only a unique strong official claim yields `matched` + non-null `best`.
- Compare/match unit is `(id, version)`; never merge titles across versions or IDs.
- `kind` is a canonical primary value; `online`, `girls`, `vocational` are exclusive, not broadly intersecting tags.
- Region (`site` + `region`), category (`kind`), family, year, practice, claim type and title similarity all affect fallback likelihood.
- Year gap 3+ gets at most 0.01 factor and normally never enters the default list.
- Keep manual selection, restore recommendation, saved associations and late-response guards working.
- Do not commit unrelated existing workspace changes.
- Release version is `2.1.0` (package/server/README/release note and static test).

## Review Focus

- QOJ long title mixing UCup and an official name must not let UCup words change official year/kind/site/practice.
- Same QOJ id with unrelated versions (`#3756` Jiangsu / Guangdong) must never cross-promote.
- Online session vs onsite regional, girls/vocational vs open regional, online round I vs II must not tie as strong matches.
- A 2026 board must rank a 2025 same-site/same-kind candidate above 2024, far above 2023; region/kind conflicts must drop below a same-site old-year candidate.
- Manual selections and stale async responses must not be overwritten by a new recommendation.

---

### Task 1: Rewrite the pure matcher and its regression suite

**Files:**
- Modify: `assets/contest-linker.js`
- Test: `tools/test-contest-linker.js`

**Interfaces:**
- `resolve({name,en,path,start}, list, limit=5)` → `{status:'matched'|'ambiguous'|'weak'|'none', best: Option|null, fallbacks: Option[]}`
- `Option = {id, version, title, start}`; `best` additionally has string `evidence`.
- Internal: `claimAnalysis(title)` returns official/series claims with parsed fields; `strongEvidence(target, claim)` returns evidence or null; `fallbackScore(target, claim)` returns internal number.

- [ ] Write failing assertions for new response shape, actual version cases, official-vs-UCup claim extraction, exclusive kind, provincial identity, ambiguity, and likelihood order.
- [ ] Run `node tools/test-contest-linker.js` and confirm failure reflects the old API.
- [ ] Implement normalization/identity parsing, title claims, strong filters, likelihood scoring and safe tie handling.
- [ ] Re-run targeted tests and a local-cache sanity scan (`#2581`, `#3169`, `#3756`).

### Task 2: Preserve all QOJ titles per version and pass `en` through the API

**Files:**
- Modify: `qoj-cdp.js`
- Modify: `server.js`
- Test: existing `tools/test-static.js`, plus linker rows with `titles` arrays.

**Interfaces:**
- Directory rows may be `{id,title,version,start,titles:[...]}`; old rows without `titles` remain valid.
- Cache schema `3`; `schema:2` disk data is accepted and normalized to a single-title row.
- `/api/qoj/resolve` accepts optional `en`, returns new resolver shape.

- [ ] Update directory extraction to collect every nonempty distinct anchor title per `id:version`, keep longest in `title`.
- [ ] Bump cache schema with backward read compatibility; make freshness checks accept schema 3.
- [ ] Add `en` and updated limit clamp in `/api/qoj/resolve`.

### Task 3: Update the picker UI to best + fuzzy fallback groups

**Files:**
- Modify: `assets/app.js`
- Modify: `assets/style.css`

- [ ] `pickBoard`/`findQoj` carry optional English title.
- [ ] `recommend` stores `best`, `fallbacks`, `matchStatus`; auto-select only `matched && best` when not manual.
- [ ] Render best with “推荐”; render all non-best only under “模糊结果（需人工确认）”; show `#id · v=…` when version exists; remove “其他赛季” branches.
- [ ] Manual search still replaces the list; clearing returns to best/fallback; choosing a fuzzy item sets manual and re-renders; restore recommendation re-requests.
- [ ] Keep qoj key navigation working with a non-option heading; status texts per design.

### Task 4: Verify the whole product

- [ ] Update `package.json`, `server.js` VERSION/BUILD, README version link, add `docs/releases/v2.1.0.md`, update static version assertion to `2.1.0`.
- [ ] Run `node tools/test-contest-linker.js`.
- [ ] Run `node tools/test-all.js`.
- [ ] Run a diffs/static sanity check for forbidden labels/fields (`alternativeOnly`, “其他赛季”) and inspect changed hunks.
- [ ] If feasible, start the existing app server only on its existing URL and verify `/api/qoj/resolve` with real snapshots; do not start a replacement GUI server.
