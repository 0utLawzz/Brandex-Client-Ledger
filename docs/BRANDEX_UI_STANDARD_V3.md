# Brandex UI Standard V3 — review build

## Design contract (owner-selected direction, preview approval pending)

| Token | Value | Use |
|---|---|---|
| Canvas | #F6F7F9 | Neutral screen background |
| Surface | #FFFFFF | Cards, tables, nav |
| Ink | #111111 | Text and outlines |
| Accent | #0D9970 | Bright teal identity, card lines and progress |
| Accessible action | #087C5C | Teal filled controls with white labels and icons |
| Deep teal | #0A6B52 | Payment/cleared, hover |
| Maroon | #7A1F1F | Series |
| Amber | #D4A800 | Attention (dark label) |
| Charge | #C94A00 | Chart or stripe; dark #A33A16 for small text |
| Danger | #B91C1C | Void/destructive (white label) |
| Info | #0369A1 | Informational stage |

- Primary actions: a pair of 2px straight vertical lines with a 2px clear gap at the left, a slightly inset black trailing icon section with subtle chamfered corners and both edges slanted and a visible accent strip at the right, carrying a white symbol, white label on filled teal. New Charge/New Client (+), Receive Payment (inbound arrow), Open Ledger/Run Report (outbound arrow). Compact Edit / Void / Delete / Restore / Save / Print have meaningful icons without the cut shape. Preserve native semantic buttons and keyboard focus; never use color alone for financial status.
- KPI cards: separate white cards, dark outline, crisp offset shadow, semantic top strips. Tables: black header / white labels, white rows, restrained horizontal/vertical borders, tabular right-aligned numbers, soft teal receiving tint with a teal edge. Stable hover background; selected state visibly marked. No synthetic bold; uppercase display by CSS, not database mutations. Keep IDs, email addresses, financial and document fields faithful to their sources.
- Motion: transform/opacity and short 130–180ms transitions; honor reduced-motion and the existing Feedback setting. Soft short click feedback, mute supported. No simulated transaction success.
- App marks from owner’s original 20-option sheet: option 04 bR on light surfaces; option 12 dark circle on dark surfaces. Exact source crops, provisional raster, no redraw. Option 06 archived, not selected. Options 07/13 horizontal and 16 hollow-outline are style references only; generated lettering omits the letter A, so do not deploy those erroneous wordmarks. Show correctly spelled BRANDEX until accurate approved horizontal asset is available. Official original logo and print assets remain untouched.
- Ledger stays static HTML/CSS/vanilla JavaScript, existing Supabase database and Vercel. Shared tokens/components are portable to React/Vite/Next or another existing web app. Future shared stack selection is a separate decision; do not migrate current apps solely for styling.
- Keep screen styling separate from print. Existing private reminders remain private: dashboard counts open reminders with Pakistan local dates; show overdue and today only, plus undated count. No schema change, outbound alerts or changes to money facts.
- Review in a branch and Vercel preview before live release. Preserve V2.1 archive and exact original assets. No cross-app deployment without separate approval.

## Theme presets
Original Workflow (default, cream #F0E8D0, panel #FAF6EE, dark header #0C0C0C, orange #C94A00, dark teal #0A6B52 and semantic KPI stripes), Dark Teal/Cream (#0A6B52, #F0E8D0, maroon header #7A1F1F, amber #D4A800), Bright Teal, Builty Yellow (white/black/electric yellow `#FFEE00`, dark labels on yellow), Brand Purple (`#441293` interface preset, not a final logo-color specification), Maroon (`#7A1F1F`), original Workflow Light and Dark Obsidian. Theme Presets inside Settings stores only the browser preference, not account records. All presets keep the same financial functions and print formatting.

- Case fee progress is a four-segment bar derived from the same existing cleared, charged/outstanding and not-charged stage statuses; no legal completion is inferred and no sums change. Payment rows stay tinted only on screen.
