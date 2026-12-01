# psychtool Web UI — Design System (`DESIGN.md`)

This document codifies the implemented and verified desktop web design system for **psychtool** (`web/`). When implementation and this document diverge, prefer the verified tokens and tests in `web/src/App.css` and `web/e2e/`, then update this file in the same change.

Product boundaries, clinical truthfulness rules, and non-goals remain governed by [`PRODUCT.md`](PRODUCT.md).

---

## 1. Visual Direction & Principles

- **Calm, flat, light-paper clinical workbench:** High legibility for long-form report drafting and source verification. Let the prose, inline citations, and source passages carry visual weight; keep chrome quiet.
- **One primary action at a time:** Only one enabled `.primary-button` may be active in the editor/egress flow at any moment (e.g., `Approve request` → `Send once` → `Save section` → `Approve section`, enforced by `web/e2e/section-edit.e2e.ts`).
- **Source-first, never modal:** Clicking a claim, citation, or evidence item populates the parallel right-hand `SourceCard` while keeping the middle editor mounted and editable (`web/e2e/workspace.e2e.ts`).
- **Never color alone:** Every status indicator pairs color with a shape and/or glyph (`○` Empty, `!` Draft, `?` Needs review, `✓` Approved) plus explicit text labels.
- **No decorative noise:** Keep clinical prose, inline citations, and exact egress previews on opaque `#FFFFFF` paper; reserve Glisse Liquid Glass surfaces for navigation chrome, interactive controls, drawers, and the right-hand `SourceCard` (degrading cleanly under `prefers-reduced-transparency: reduce`).

---

## 2. Color Tokens (`web/src/App.css`)

All UI surfaces must reference CSS custom properties from `:root` rather than raw hex values.

| Token | Hex | Role |
| --- | --- | --- |
| `--paper` | `#FFFFFF` | Primary surface, clinical writing canvas |
| `--paper2` | `#FAFAFA` | Subtle secondary surface (card footers, location pills) |
| `--paper3` | `#F2F2F2` | Hover tint, quoted passage fill, progress track |
| `--card` | `#FFFFFF` | Opaque content card (`.egress-meta`, `.egress-preview`, `.evidence-list > li`) |
| `--ink` | `#1D1D1D` | Primary text, privacy banner background |
| `--ink2` / `--muted` | `#666666` | Secondary text, labels, metadata |
| `--line` | `#E5E5E5` | Structural dividers and card borders |
| `--line2` | `#D9D9D9` | Stronger dividers, preview box borders |
| `--ctl` | `#858585` | Interactive control borders (≥3:1 non-text contrast on white) |
| `--accent` | `#E8460F` | Active rail indicator, quote border, intake control accent |
| `--accent-ink` | `#C42A00` | AA-deepened primary CTA fill (`--lg-fill` on `.app-shell`) and accent text on white |
| `--accent-ink-h` | `#A32300` | Primary CTA hover |
| `--accent-bg` / `--accent-soft` | `#FFF8F5` | Selected/hovered row and active toggle surface |
| `--ok` / `--ok-bd` / `--ok-bg` | `#00753D` / `#008847` / `#F1FAF3` | Approved / Verified / Saved feedback |
| `--chk` / `--chk-bd` / `--chk-bg` | `#7D5A3C` / `#C98A3E` / `#FFF5ED` | Draft / Needs review / Clinician-authored / Synthetic confirmation |
| `--un` / `--un-bd` / `--un-bg` | `#9B3B36` / `#D33D3D` / `#FFF3F1` | Empty / Unverified / Error banners |
| `--hl` | `#FFDACD` | Text selection and source passage highlight `<mark>` |
| `--glass-surface` | `rgba(255, 255, 255, 0.78)` | Frosted chrome surface (`.topbar`, `.section-rail`, `.review-panel`) |
| `--glass-surface-strong` | `rgba(255, 255, 255, 0.88)` | Frosted elevated chrome (`.editor-toolbar`, control fill) |
| `--glass-surface-subtle` | `rgba(250, 250, 252, 0.74)` | Secondary frosted strip (`.case-strip`, `.source-hint`) |
| `--glass-blur` | `blur(18px) saturate(165%)` | Backdrop blur (disabled under `prefers-reduced-transparency: reduce`) |
| `--glass-rim` | `rgba(255, 255, 255, 0.92)` | Specular top inset rim highlight |

### Contrast Floor (Enforced by `web/e2e/contrast.e2e.ts`)
- Normal text: **≥ 4.5:1**
- Large text & non-text UI indicators (form borders, focus rings): **≥ 3.0:1**
- Focus ring: `2px solid var(--accent-ink)` with `outline-offset: 3px` on `:focus-visible`.
- The section sheet (`.section-canvas`) is opaque `#F9F5EE`. The writing field (`.editor-input`) and egress preview remain opaque `#FFFFFF`.

---

## 3. Typography, Glisse & CSP

Content-Security-Policy (ADR 0011): `script-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'` (inline styles permitted solely for `glisse` runtime optical refraction and style sheets; **never** load remote fonts or scripts). All fonts are bundled locally into `dist/assets/` via Vite (SIL OFL 1.1):

- **Sans (`--sans`):** `"Geist"` (variable `.woff2` from npm `geist`, fallback `"Proto Sans"`). Body default `15px / 1.6`; editor prose `15px / 1.75`; UI labels `12px–13px`.
- **Serif (`--serif`):** `"Instrument Serif"` (self-hosted `web/src/fonts/InstrumentSerif-Regular.ttf`, SIL OFL 1.1). Used only for the current section title (`.paper-title`). Body, controls, and metadata stay in Geist. (User confirmed, 2026-12-01.)
- **Mono (`--mono`):** `"Geist Mono"` (variable `.woff2` from npm `geist`, fallback `"Proto Mono"`). Used for case IDs, source IDs, version tags, hashes, and `.egress-preview`.
- **Tabular numerals:** Apply `font-variant-numeric: tabular-nums` to counts and progress readouts (`.case-meta`).
- **Component library (`glisse`):** Action buttons (`Button`), dropdowns (`Select`), text/date fields (`Input`), checkboxes (`Checkbox`), approval progress (`Progress`), and drawer / `SourceCard` / egress containers (`Glass variant="regular"`) use `glisse` (`0kzh/glisse`, MIT) with `--lg-fill: var(--accent-ink)` scoped to `.app-shell`. Native `<textarea>`, `<input type="file">`, and semantic row/citation links remain native HTML.

---

## 4. Layout Shell & Breakpoints

```text
[ .topbar (56px) ]  Brand | Case | Status
[ .privacy-banner ] Persistent non-HIPAA notice (never scrolled away)
[ .report-grid ]    .section-rail (256px) | .section-canvas (1fr, warm sheet) | .review-panel
                    Review column: Source (citations) | Case (create, template, six tools)
                    Open tools stay inside .review-panel. They do not sit above the grid.
```

The writing sheet (`.section-canvas`) is `#F9F5EE` (`--sheet`). The textarea, egress preview, and other clinical writing fields stay opaque `#FFFFFF`. Quiet cards use `#F7F7F5` (`--card-quiet`). Accent stays `#C42A00`. (User confirmed, 2026-12-01.)

| Breakpoint | Behavior |
| --- | --- |
| `>= 1101px` | `.app-shell` locks to `100vh; overflow: hidden`; 3 columns scroll independently inside `.report-grid` (`.workspace` scrolls if a drawer opens). The review column stays on screen, including at 1280. |
| `<= 1100px` | `.app-shell` unlocks to natural page scroll; `.review-panel` drops below the editor (`grid-column: 1 / -1`) and stays in that scroll. The grid is content-height (`overflow: visible`), so Case tools are not clipped. |
| `1025px–1180px` | `.topbar` stays single-row `56px` by hiding `.brand-description` and tightening picker widths. |
| `<= 1024px` | `.report-grid` stacks vertically; `.section-rail ol` becomes a horizontal scroll-snap strip (`min-width: 148px; max-width: 210px`); `.editor-toolbar` unsticks. |
| `<= 900px` | `.topbar` switches to `height: auto; flex-wrap: wrap` with compact `8px 12px` padding/gaps. |
| `<= 720px` | Multi-column drawer forms (`.upload-panel`, `.paste-panel`, `.upload-fields`) and `<dl>` grids collapse to 1 column; `.case-actions-sep` hides. |

---

## 5. Component Patterns

- **Sticky Editor Toolbar (`.editor-toolbar`):** Anchored directly under the section title in `.section-canvas`, holding `Approve section`, `Save section`, `Saved`/`Unsaved changes` state, and compact inline `Status` / `Reviewer` controls.
- **Claim Rows (`.claim-row`):** Two-column layout (`18px` checkbox + full-width `.claim-source` button). Claim prose sits on top (underlined on hover only); `StatusTag` + monospace `claim.id` sit on a metadata row underneath.
- **Right Source Inspector (`.review-panel`):** Flex column with `.inspector-head` (approval count + `.approval-track` progress bar), `.inspector-body` (active `SourceCard` or dashed empty hint), and `.inspector-footer` (`margin-top: auto` for static status legend and development disclaimer).
- **Source Card (`.source-card`):** Displays `data-testid="source-location"` once as a subtle pill bar (`--paper2`), omitting duplicate `Material` / `Version` rows in `<dl>` when `location` is present. Never fabricates page numbers.
- **Drawers (`.names-panel` variants):** Always `align-items: start` with `margin: 12px 20px` and `padding: 20px 24px`.
  - `.upload-panel` / `.paste-panel`: Left explanation column (`grid-row: 1 / span 2` on upload), right 2-column form, warm-amber `.synthetic-confirmation` callout, natural-width submit button (`justify-self: start`).
  - `.evidence-panel`: Full-width container with responsive 2-column `.evidence-list` cards; each card integrates `.evidence-choice-controls` in a `--paper2` footer bar.
  - `.egress-panel`: Self-contained `--paper2` review card with `--card` inner boxes for `.egress-meta` and `.egress-preview`. Prepare, Approve, and Send remain strictly separate actions.

---

## 6. Guardrails & Verification

- **No Export entry (Q7):** Do not add Export buttons, links, or menu items (`web/tests/export-ui.test.ts`, `web/e2e/workspace.e2e.ts`).
- **Privacy banner & copy (R15):** Keep `.privacy-banner` visible outside the scrollable workspace; never claim HIPAA compliance (`web/e2e/privacy.e2e.ts`).
- **Reduced motion:** All transitions and smooth scrolling disable under `@media (prefers-reduced-motion: reduce)`.
- **Required checks before shipping UI changes:**
  ```bash
  cd web && npm run build
  cd web && bun test
  cd web && PW_CHROMIUM_CHANNEL=chrome npx playwright test
  ```
  - `web/e2e/contrast.e2e.ts` must report **0 failures**.
  - `web/e2e/visual.e2e.ts` must stay **≤ 2.0%** masked diff at `1440×900`, `1280×800`, and `1024×768`.
