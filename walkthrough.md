# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unsanitized HTML Rendering | `app.js` | 50, 431, 562 | Client names, trademark numbers, folder IDs, and particulars were inserted into DOM templates without escaping. | High | Fixed | Escaped all user and database text with `escHtml()` / `clientDisplayText()` before inserting into HTML templates. |
| Unsanitized HTML Rendering | `gaps.js` | 6, 43, 160, 220, 330 | Dashboard rows, client cards, stage badges, case dropdowns, and ledger rows rendered raw text into `innerHTML`. | High | Fixed | Escaped all interpolated values with `clientDisplayText()` and switched looped DOM writes to joined templates. |
| Unsanitized HTML Rendering | `brand-patch.js` | 30, 221, 240 | Recent ledger table rows, client contact headers, and case filter options rendered raw strings into HTML. | High | Fixed | Wrapped all client, case, and ledger fields in `clientDisplayText()`. |
| Repository & Migration Exposure | `server.js` | 21–51 | Static middleware served internal files including SQL migrations, docs, `server.js`, `package.json`, `bun.lock`, and markdown files. | Medium | Fixed | Added explicit path and extension deny rules returning `404` for internal directories and non-public files. |
| Missing HTTP Security Headers | `server.js`, `vercel.json` | 10–19, 8–16 | Responses lacked `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`. | Medium | Fixed | Configured security response headers in Express and Vercel while keeping iframe compatibility intact. |
| Untrusted Connection Override | `app.js` | 7–19 | Any value stored in `localStorage.bx_supabase_url` was accepted as the Supabase API origin without protocol or domain checks. | Medium | Fixed | Added `safeSupabaseUrl()` to restrict overrides strictly to `https://` origins ending in `.supabase.co`. |
| CSV Formula Injection | `app.js` | 589–595 | Exported CSV cells containing leading `=`, `+`, `-`, `@`, tab, or carriage return characters could execute spreadsheet formulas on open. | Medium | Fixed | Added `csvCell` formula neutralization prefixing risky leading characters with `'` and revoking object URLs after export. |
| Untrusted Evidence Preview URL & Negative Amounts | `workflow-updates.js`, `gaps.js`, `brand-patch.js` | 219–229, 383, 270 | `previewEvidence()` assigned arbitrary URLs to `<img src>`, and ledger entry forms accepted zero or negative numbers or duplicate clicks. | Medium | Fixed | Added `isSafeHttpUrl()` `http(s)://` validation for evidence previews, positive finite amount validation, and submit button locking. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Supabase Keys & Secrets | `app.js`, `.env.example` | Only the public Supabase `anon` key is present in client code; `SUPABASE_SERVICE_ROLE_KEY` is never hardcoded or exposed to the browser. |
| Database Access Control | `supabase/migrations/004_staff_auth_stage_gates.sql`, `005_reconcile_staff_rls.sql` | Staff sign-in is enforced via Supabase Auth and Postgres Row-Level Security policies before reading or modifying financial records. |
| Report & Print Output | `gaps-print.js` | All client, trademark, and receipt details in printable A4 statements and acknowledgments are escaped with `escPrint()` / `clientDisplayText()`. |
| Dependency Vulnerabilities | `bun.lock` | `bun audit` completed across all 67 resolved packages with 0 known vulnerabilities found. |

## PoC Verification

### 1. Unsanitized HTML Rendering in Ledger Rows & Client Cards

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsanitized HTML Rendering |
| Impact | High |
| Affected File | `gaps.js:43,220,330` and `app.js:50,431` |
| Test Scenario | Saving or rendering a trademark number or particulars containing `<img src=x onerror=alert(1)>` |

#### How It Was Fixed
All database-backed and user-supplied fields (`tm_no`, `application_name`, `folder_no`, `client_name`, `details`, `stage`) are encoded with `escHtml()` or `clientDisplayText()` so `<`, `>`, `"`, `'`, and `&` are converted to HTML entities before any `innerHTML` assignment.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload `<img src=x onerror=alert(1)>` enters `renderClientEntries` or `renderClients` | Input enters row/card builder |
| 2 | `clientDisplayText()` at `gaps.js:43` replaces `<`, `>`, `"` with `&lt;`, `&gt;`, `&quot;` | Markup is neutralized into plain text |
| 3 | Final HTML string is assigned to `tbody.innerHTML` or `grid.innerHTML` | **Handled Safely** — renders literal text with zero script execution |

#### Conclusion
**Fix Verified** - Encoded HTML entities prevent injected markup from being parsed as executable DOM elements or event handlers.

---

### 2. Repository & Database Migration File Exposure

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive File Exposure |
| Impact | Medium |
| Affected File | `server.js:21–51` |
| Test Scenario | HTTP GET request to `/supabase/migrations/001_initial_schema.sql` or `/server.js` |

#### How It Was Fixed
Added a pre-static middleware guard in `server.js` inspecting `req.path` against blocked prefixes (`/supabase/`, `/docs/`, `/node_modules/`, `/.git/`, `/.aistudio/`), exact internal filenames (`server.js`, `package.json`, `bun.lock`, `vercel.json`, markdown docs), and blocked extensions (`.md`, `.sql`, `.pdf`), returning `404` immediately.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives for `/supabase/migrations/001_initial_schema.sql` | Enters Express middleware at `server.js:39` |
| 2 | `BLOCKED_PREFIXES.some(...)` and `reqPath.endsWith('.sql')` evaluate to `true` at `server.js:43-45` | Request matched as internal resource |
| 3 | Middleware executes `return res.status(404).end()` at `server.js:48` | **Handled Safely** — file is never passed to `express.static` |

#### Conclusion
**Fix Verified** - Internal server files, documentation, lockfiles, and SQL migrations cannot be fetched over HTTP.

---

### 3. CSV Formula Injection in Ledger Exports

#### Summary
| Field | Value |
|---|---|
| Issue Type | Spreadsheet Formula Injection |
| Impact | Medium |
| Affected File | `app.js:589–595` |
| Test Scenario | Ledger entry `details` set to `=CMD|'/C calc'!A0` exported via `exportCSV()` |

#### How It Was Fixed
Each cell passes through `csvCell()` which checks leading `=`, `+`, `@`, `\t`, `\r`, or non-numeric `-` values and prepends an apostrophe (`'`) before RFC-4180 quoting.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `=CMD|'/C calc'!A0` enters `csvCell(value)` at `app.js:589` | Cell string evaluated |
| 2 | `/^[=+@\t\r]/.test(str)` matches `=` at `app.js:591` | Prefixed with `'` → `'=CMD|'/C calc'!A0` |
| 3 | Quoted CSV row is written to `Blob` and downloaded | **Handled Safely** — spreadsheets treat the cell as plain text |

#### Conclusion
**Fix Verified** - Formula-prefixed text in exported CSV files cannot trigger spreadsheet command evaluation.

---

### 4. Untrusted Supabase Origin Override & Non-Positive Financial Amounts

#### Summary
| Field | Value |
|---|---|
| Issue Type | Endpoint Override & Input Validation Bypass |
| Impact | Medium |
| Affected File | `app.js:7–19`, `gaps.js:383,447`, `brand-patch.js:270`, `workflow-updates.js:219–229` |
| Test Scenario | `localStorage.setItem('bx_supabase_url', 'https://attacker.example')`, `javascript:alert(1)` evidence URL, or `-5000` charge amount |

#### How It Was Fixed
`safeSupabaseUrl()` rejects any URL not using `https:` and a `.supabase.co` hostname; `isSafeHttpUrl()` rejects non-`http(s)://` evidence image previews; charge, receiving, and edit forms validate `Number.isFinite(amount) && amount > 0` and lock submit buttons until completion.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `https://attacker.example` passed to `safeSupabaseUrl()` at `app.js:7` | Hostname check `!parsed.hostname.endsWith('.supabase.co')` fails |
| 2 | Function falls back to `DEFAULT_SUPABASE_URL` at `app.js:15` | Untrusted origin discarded |
| 3 | Similarly, `-5000` fails `amount <= 0` at `gaps.js:383` and `javascript:...` fails `isSafeHttpUrl()` at `workflow-updates.js:219` | **Handled Safely** — rejected with user feedback toast |

#### Conclusion
**Fix Verified** - Stored endpoint overrides, evidence preview URLs, and financial amounts are strictly validated before execution or persistence.
