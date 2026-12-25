# Brandex Client Ledger — Theme & Design Instructions (v2.0)

**Status:** UI baseline to preserve · 24 December 2026  
**Repository:** [0utLawzz/Brandex-Client-Ledger](https://github.com/0utLawzz/Brandex-Client-Ledger)  
**Purpose:** Every future Ledger feature must look and behave like part of the existing application. This document is a design contract, not a redesign request.

## 1. The current design is approved

**Original Workflow (V3) is the owner's selected default, pending preview approval.** Cream #F0E8D0, panel #FAF6EE, charcoal #0C0C0C header, burnt orange #C94A00 primary action, dark teal #0A6B52 payment/open, and semantic colored KPI stripes. Bright Teal, Builty Yellow, Purple #441293, Maroon #7A1F1F, previous Workflow Light and Dark Obsidian remain Settings alternatives. White surfaces and neutral `#F6F7F9` canvas, ink `#111111`, brand bright teal `#0D9970`, dark teal `#0A6B52`, and contrast-safe filled-control teal `#087C5C` with white labels/icons. Semantic colors remain amber for attention, maroon for series, burnt orange for due/charges, blue for information, red for void/destructive. Use separate KPI cards with dark outlines, offset shadows, colored top strips, and CSS-only double vertical starting lines and inset slanted black/white icon ends for large primary actions. Compact buttons retain a simple shape and meaningful icon. No fake bold. Uppercase presentation where appropriate, preserving exact stored data and email/phone values. Keep dark mode selectable and all print output unchanged. Brandex official logo remains unchanged; owner-selected option 04 bR and 12 dark circle app marks are exact provisional source crops; the official master remains separate. Architecture remains static HTML/CSS/vanilla JS and existing Supabase; common tokens and component contract are framework-neutral. See `docs/BRANDEX_UI_STANDARD_V3.md`.

Source hierarchy: `index.html` loads `styles.css`, `workflow-updates.css`, inline styles, `ui-enhancements.css`, and finally `variation2.css`. The latter is the dark screen-theme authority and contains separate print overrides. The default light theme is governed by office-light.css and the office panel styling. The earlier CSS is a working dependency, not removable solely because it contains older tokens. `assets.js` may load `phase2.css` dynamically; trace load order before editing.

## 2. Screen color palette

Use existing CSS variables rather than new hard-coded colors.

| Role | Hex / value | Existing variable |
|---|---|---|
| Obsidian canvas | `#121418` | `--bg` |
| Header/footer | `#0D0F12` | `--bar-bg` |
| Card/panel | `#1A1E24` | `--panel`, `--paper`, `--card` |
| Raised surface/table header | `#222731` | `--bg-alt`, `--paper-sub` |
| Primary text | `#F2F4F7` | `--ink`, `--text`, `--black` (legacy name) |
| Secondary text | `#94A3B8` | `--muted` |
| Primary coral/orange | `#FF4D30` | `--accent`, `--danger` |
| Receiving/success teal | `#00E6B8` | `--teal`, `--accent2`, `--accent4` |
| Pending/attention amber | `#E29525` | `--accent3` |
| Informational blue | `#38BDF8` | Existing Stage 3 color |
| Normal border | `rgba(255,255,255,0.10)` | `--border` |
| Strong border | `rgba(255,255,255,0.18)` | `--border-strong` |

**Status conventions:** S1 amber, S2 teal, S3 blue, S4 coral. A charge/outstanding amount is coral; receiving/cleared payment is teal. Always pair color with a readable label. Missing evidence or ledger information is not zero, paid, or completed. Use an explicit warning or missing label.

## 3. Screen typography

- **Display:** Oswald (`--font-display`), condensed uppercase headings and brand titles, typically weight 600. Page titles 30–42px.
- **Body:** Manrope (`--font-body`), sentence-case descriptions, input values and readable supporting text; typical 13px.
- **Labels/numbers:** Space Mono (`--font-mono`), buttons, field labels, code/ID, dates, badges, table heading/meta, and financial amounts. Use tabular numerals; right-align money when appropriate.
- Keep names, emails, identifiers and source values exactly as entered. Uppercase may be a CSS presentation style, not a destructive transformation of stored data.
- Do not replace these screen fonts with the report-specific fonts below.

## 4. Layout and shared component rules

| Element | Standard |
|---|---|
| Navbar | Sticky, 72px desktop, dark bar, 3px coral bottom border, 40px original logo, active coral tab |
| Main | Up to 1600px, 24px × 28px desktop spacing |
| Cards/panels | Dark panel, 1px subtle outline, 6px corner radius, no unnecessary decorative shadows |
| Buttons | Reuse `.btn`, `.btn.prim`, `.btn.ok`, `.btn.del`, `.btn.sm`; ~38px default height, 4px radius, mono labels; coral for primary, teal for confirmed success, outlined destructive actions |
| Inputs | Reuse `.fi`, `.fsel`, `.flbl`, `.fgroup`; ~40px, dark surface; strong border, 4px radius, visible coral focus |
| KPI band | Existing five-card desktop strip; clear totals with mono numeric values and semantic colors |
| Tables | Reuse `.lt`, `.amt-due`, `.amt-rec`, `.date-cell`, `.charge-row`, `.receiving-row`, `.stage-b`; clear column boundaries, compact readable rows, no fake data |
| Modals | Reuse `.mo`, `.mbox`, `.mh`, `.mb`, `.mf`; consistent title/controls; keyboard accessible, scrollable when needed |
| Footer | Match dark navigation; established Brandex contact links and credits |
| Feedback | Existing toast/loading controls; visible progress for real operations; do not simulate a successful save or fabricate a progress percentage |

**Responsive behavior:** retain the established 1280px, 1024px and 760px breakpoints. On smaller screens, reflow the client sidebar/detail panels, dashboard KPIs and filters; keep wide transaction tables horizontally scrollable rather than hiding fields. Preserve keyboard focus, useful error messages, and disabled/loading states. Motion should be short and restrained, respect reduced-motion preferences and user feedback settings, and never block tasks.

## 5. Brand identity

- Use the original supplied Brandex assets; retain the currently referenced `assets/brandex-logo-15.png`, favicon and lockups unless the owner requests a replacement. Do not redraw, recolor, stretch or generate an alternative logo.
- Maintain existing Brandex legal name, logo proportions, contact header and footer. Existing actual label/website/contact links are source-controlled in `index.html`, `assets.js` and `gaps-print.js`; do not invent contact details.
- Screen accent is the Ledger's existing coral. The Brandex family palette and original mark are not a reason to recolor the whole interface.
- All new features must share the established component styles, not look like a separate app.

## 6. Print and PDF standards (distinct from screen theme)

### A. Existing application print baseline

Retain the paper-friendly built-in print templates in `gaps-print.js` and the `@media print` section of `variation2.css`. White paper, dark ink (`#111827`), Arial/Helvetica, light rules, no dark page background, no application chrome. Retain the shared Brandex header/footer on print jobs, receipt/acknowledgment structure, and all monetary values. Payment methods remain stored for reconciliation but are not displayed in ledger/report print rows. Do not modify currently working native receipt templates merely because a new PDF format is requested.

### B. Owner-approved A/X bulk ledger report format

When implementing or exporting the **three bulk reports**, use the approved new format. Do not copy the source workbook formatting or change the established print layout:

| Role | Approved |
|---|---|
| Heading | Science Gothic |
| Body | Bebas Neue |
| Header accent | `#C46300` |
| Alternate row V1 | `#FCF7F2` alternating with white (printer-friendly) |
| Borders | Thin black lines, no heavy background ink |
| Missing ledger | Clearly visible amber warning / `! MISSING` label; never present unknown as PKR 0 |

1. **Detailed import/reconciliation report:** A4 landscape; client code/name, source rows, cases, database entries, charges, receipts, balances and reconciliation; exceptions separately marked.
2. **Combined balance register:** A4 portrait; code, name and closing balance; prepared/approved signatures, date, seal space. A clearly highlighted missing-ledger list at the end with each folder's direct case-subfolder count. Exclude unknown balances from financial totals.
3. **Individual ledgers:** A4 landscape; full client header only on first page of each client; repeat column-heading row (source row 4 equivalent) on continuation pages; include actual rows only, then four blank writing rows and closing totals/footer. No 1,000-row unused print areas. Preserve the original ledger data and calculations.

Print readability and numeric accuracy take precedence over decoration. Use embedded fonts for PDF generation where available; if rate/availability requires a fallback, report it rather than silently changing the design.

## 7. Future change rules

- Read this file and `docs/PROJECT_MEMORY.md` before introducing a change. Preserve working Ledger functionality and production data; financial records are not styling assets.
- Implement small requested improvements within existing components. Do not restart the project, remove dependencies, or build a second Ledger. Use the existing data model and clear distinction between Ledger financial records and CMS case workflow.
- Financial approval, pending requests, recorded charges, and confirmed payments must remain distinct; no misleading status or balance. Do not change posting semantics merely to make UI counts look consistent.
- Keep screen/print rules isolated. Use responsive and keyboard-friendly behavior, confirmation for material data-changing actions, and plain-language feedback.
- Check the feature in the existing Ledger UI and its applicable print view. Verify amounts, headers, legibility, and no unrelated visual regressions. Update this document only when the owner explicitly approves a design change.

## Reference files

- [Active screen and print theme — variation2.css](https://github.com/0utLawzz/Brandex-Client-Ledger/blob/main/variation2.css)
- [Screen style inheritance — ui-enhancements.css](https://github.com/0utLawzz/Brandex-Client-Ledger/blob/main/ui-enhancements.css)
- [Base CSS — styles.css](https://github.com/0utLawzz/Brandex-Client-Ledger/blob/main/styles.css)
- [Component updates — workflow-updates.css](https://github.com/0utLawzz/Brandex-Client-Ledger/blob/main/workflow-updates.css)
- [Native print templates — gaps-print.js](https://github.com/0utLawzz/Brandex-Client-Ledger/blob/main/gaps-print.js)
- [Workflow design-document reference](https://github.com/0utLawzz/Brandex-Workflow/blob/main/THEME.md)

**Golden rule: The Ledger's existing good design is the baseline. Add functionality; do not redesign it.**
