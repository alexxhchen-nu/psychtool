# psychtool — Session Handoff (`HANDOFF.md`)

- **Updated:** 2026-12-01 08:35 PST
- **Repository / Branch:** `alexxhchen-nu/psychtool` (`main` at `e2b123d`, this handoff). The UI checks below were run on `67fde15`.
- **Scope Completed:** Desktop Web UI polish, `DESIGN.md`, self-hosted `geist` typography, and full migration of all web controls & drawer surfaces to `0kzh/glisse` (`glisse@^1.0.1`).

---

## 1. Current State (Committed & Pushed to `origin/main`)

| Commit | Summary |
| --- | --- |
| `5004144` | Polished desktop workbench chrome: single-row `56px` `.topbar`, grouped `.case-actions`, sticky `.editor-toolbar`, two-line `.claim-row`, deduplicated `SourceCard` location. |
| `d32a28d` | Polished Upload, Paste, Evidence, Dimensions, Intake, and Egress drawer layouts. |
| `69cb53c` | Refined `1024px` and `720px` narrow-viewport section rail and topbar spacing. |
| `590167c` | Added [`DESIGN.md`](DESIGN.md) codifying tokens, breakpoints, component patterns, and test guardrails. |
| `8d48d76` | Added self-hosted `geist@^1.9.2` (`Geist` + `Geist Mono` variable `.woff2`) bundled locally via Vite. |
| `cb4ae82` | Installed `glisse@^1.0.1` (MIT), updated CSP `style-src` to `'self' 'unsafe-inline'` (see [`docs/adr/0011-local-security-baseline-and-audit-log.md`](docs/adr/0011-local-security-baseline-and-audit-log.md)), and upgraded core chrome & `SourceCard` to Glisse. |
| `67fde15` | Completed full Glisse migration across `web/src/App.tsx` and all `web/src/components/*` (`Glass`, `Button`, `Select`, `Input`, `Checkbox`, `Progress`), unified `--lg-fill: var(--accent-ink)` on `.app-shell`, fixed topbar `<Select>` chevron padding, and resolved Glisse idle GPU pre-warm (`liftAhead`) contrast interference. |

### Native HTML Intentionally Retained
- `<textarea>` (section editor, paste text, claim text, identifying names) and `<input type="file">` (upload material, upload dimension list) — Glisse does not provide these controls.
- Semantic clickable text/row items: `.section-link`, `.claim-source`, `.evidence-item`, and inline superscript `.cite` markers.
- Clinical writing paper (`.section-canvas`, `.editor-input`, `.egress-preview`, `.egress-meta`) remains **100% opaque `#FFFFFF`**.

---

## 2. Verified Checks (Latest Run on `67fde15`)

- `cd web && npm run build`: **pass** (`tsc -b && vite build`)
- `cd web && bun test`: **236 pass / 0 fail** (16 files)
- `uv run --all-extras pytest tests/test_security.py -q`: **40 passed** (1 warning)
- `cd web && PW_CHROMIUM_CHANNEL=chrome npx playwright test`:
  - Full 33-test suite: 32 passed on first run; `e2e/contrast.e2e.ts` failed only on Glisse's idle `inert` pre-warm clone (`liftAhead`).
  - After CSS fix in `67fde15`, re-ran `e2e/contrast.e2e.ts`, `e2e/security.e2e.ts`, `e2e/visual.e2e.ts`: **3 passed**
    - `contrast.e2e.ts`: **201 measured, 0 failures**, min `3.1:1`
    - `security.e2e.ts`: **0 CSP console errors**, strict headers verified
    - `visual.e2e.ts`: `1440×900` **1.03%**, `1280×800` **1.10%**, `1024×768` **1.77%** (all ≤ 2.0% threshold)
- Live `1440×900` visual inspection completed for both main three-column workspace and expanded Glisse drawer.

---

## 3. Environment & Toolchain Gotchas

- **Installing frontend dependencies in `web/`:** CI runs `bun install --frozen-lockfile` there. That command currently fails because `geist` and `glisse` are in `package.json` but missing from `web/bun.lock`. Run `bun install` in `web/` and commit the updated lockfile. Do not use `npm install --no-package-lock` for this tree. (`bun test` works normally.)
- **Running Python tests:** Always use `uv run --all-extras pytest` (bare `uv run pytest` lacks `fastapi`).
- **Running Playwright E2E:** Set `PW_CHROMIUM_CHANNEL=chrome` (uses system Chrome). Stop any running `psychtool-server` on port `8000` first, because Playwright's `webServer` binds `127.0.0.1:8000` with `reuseExistingServer: false`.
- **Glisse + `contrast.js` notes:**
  - `--lg-fill` must be set on `.app-shell` (not only `:root`) so it overrides Glisse's `:where([data-theme=light])` default `#007aff`.
  - Filled Glisse buttons must specify explicit hex `background-color` (`var(--accent-ink)` / `var(--accent-ink-h)`) rather than Glisse's `color-mix()` hover, because `web/scripts/contrast.js` only parses `rgb()`/`rgba()`.
  - `.lg-button:not(:active):not([data-pressed]) > [inert][aria-hidden="true"] { visibility: hidden; }` prevents Glisse's 4-frame `opacity: 0.02` idle pre-warm clone from triggering false contrast failures without affecting active press animations.

---

## 4. Product & Compliance Guardrails (Do Not Regress)

- Prototype is **not HIPAA compliant** and not connected to a real clinical model. Keep `.privacy-banner` visible on every screen: outside the workspace scroller on the desktop shell, and pinned when the page itself scrolls.
- Never add an Export button or menu entry (Q7, enforced by `web/tests/export-ui.test.ts` and `web/e2e/workspace.e2e.ts`).
- Keep **Prepare / Approve / Send** strictly separate in `EgressReviewPanel`, and enforce **one enabled `.primary-button` at a time** in `.section-canvas` (`web/e2e/section-edit.e2e.ts`).
- `SourceCard` sits beside the editor above 1280px and spans the full width under the editor at 1280px and below. It is never a modal overlay and never fabricates page numbers.

---

## 5. Suggested Next Steps

1. **Do not start a live model or M2 until the user explicitly prioritizes one named item.** M2 includes export. The no-export rule in section 4 stays in force until that prioritization names export. If a named item is prioritized, keep the exact egress preview, redaction gate, and audit log intact.
2. **Optional layout check, unstarted until the user prioritizes mobile.** Verify `prefers-reduced-transparency: reduce` and narrow layouts at `720px` with Glisse drawers. Do not add a dark theme as part of that check.
3. **README sync** (only when user-facing product capabilities or counts change): update `README.md`, `README.zh-CN.md`, and `README.en.md` together per [`AGENTS.md`](AGENTS.md).
