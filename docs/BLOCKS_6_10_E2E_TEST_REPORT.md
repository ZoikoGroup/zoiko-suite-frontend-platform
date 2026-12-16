# Blocks 6–10 end-to-end test report (37 services), 2026-12-15

**Result (updated after the Block 7 work, same day):** all 37 services pass end to end. compliance-status-svc, which failed in the first run, now passes: the console keeps Evaluate and the gap register and adds `main`'s new status records, and the backend serves both (local branch `fix/blocks-7-compliance-evaluate-gaps`, see [Backend changes](#backend-defects-found-on-main)). A manual API probe of every service passes 267 of 268 checks (99.6%); the one refusal is esignature-integration-svc sending an envelope, which needs a DocuSign sandbox account (the adapter is now built). Eight services have **no outside provider connected**, so their provider features are not complete.

## Update: Block 7 and the manual probe

| Check | Result |
|---|---|
| Tax & Compliance Playwright tests (`--grep` compliance, tax, VAT, withholding, corporate tax, filing, exception, determination) | 32 / 32 pass, including the 4 compliance-status tests that failed below and a new "compliance status by domain" lifecycle test |
| Manual probe through the gateway, all 37 services: health, create (201 with id), validation (4xx JSON), list (JSON array), read-back, read by id where offered, other tenant sees nothing | 267 / 268 checks; 36 / 37 services at 100%. esignature-integration-svc 9 / 10: profiles pass, envelope send is 503 `esignature_provider_not_configured` |
| `/admin/service-inputs`, the 37 sample requests sent to each service's registered port | 37 / 37 |

| Block | Services at 100% | Checks | % |
|---|---|---|---|
| 6 | 11 / 11 | 79 / 79 | 100% |
| 7 | 9 / 9 | 67 / 67 | 100% |
| 8 | 7 / 7 | 49 / 49 | 100% |
| 9 | 4 / 4 | 28 / 28 | 100% |
| 10 | 5 / 6 | 44 / 45 | 97.8% |
| **Total** | **36 / 37** | **267 / 268** | **99.6%** |

Changes since the first run:

- `c2e726c` (console): a "Compliance Status by Domain" section on `/admin/compliance` (record a status, update it from its row with `expected_version`); evaluations are read from `/v1/compliance-status/evaluations`. Evaluate and gaps stay.
- `543eb23` (`docker-compose.services.yml`): seven local services published host ports that `lib/api/config.ts` does not use, so Service Inputs reached nothing on 8135, 8202, 8176, 8204, 8205 and 8200, and 8129 answered as withholding-tax-svc where the registry has purchase-order-svc. Only the host side moved. Containers started from an older copy of the compose file keep the old ports.

The first run's details follow unchanged.

## What was tested

| Item | Value |
|---|---|
| Frontend | `vasu-deva` at `543eb23` (first run: `937b610`): `main` (`0597c8b`, PR #61) plus the two fixes below. Production build (`next build`, Next.js 16.4.6). |
| Backend | `zoiko-suite-backend` `origin/main` `c2c2611b` (PR #278), with the two proposed fixes in [Backend defects](#backend-defects-found-on-main). |
| Runtime | The local `zm` Docker stack (`E:\zaudit\zmain`), reached through its gateway at `http://127.0.0.1:18280`. 13 of the 37 services had changed on `main` since `zm` was built (`26145e73`), so they were rebuilt from `c2c2611b` (`E:\zaudit\zmain\zm-main-override.yml`). Their new migrations were all additive and were applied to the existing databases. exception-escalation and compliance-status run on fresh databases built from `main`'s own migrations. |
| Suite | `tests/e2e-blocks` (116 tests, `playwright.blocks.config.ts`), driving the console in Edge. |
| Test data | A freshly generated tenant, legal entity and two principals per run. No other tenant's data is read or written. |
| Authorization | `zm-policy-stub` grants every decision. The 403s seen come from service logic (separation of duties, tenant scope), not from real policies. |
| Not covered | Production. The local stack is not a production environment. The 81xx containers that `npm run dev` targets by default are this repo's Node mock (`mock-svc`), not the backend. |

## Overall result

| Run | Tests | Passed | Failed | Not run |
|---|---|---|---|---|
| Full suite, one pass (28.8 min) | 116 | 77 | 8 | 31 |
| Serial-skipped API tests, rerun | 30 | 30 | 0 | 0 |
| Block 8–10 creates, lifecycle actions and two isolation checks, rerun | 32 | 25 | 1 (banking form, see below) | 6 |
| Block 8–10 creates without the treasury-dependent test, rerun | 18 | 18 | 0 | 0 |
| Key rotation, rerun | 1 | 1 | 0 | 0 |

Why tests did not run: `api.spec.ts`, `block8-10-create.spec.ts` and `lifecycle-actions.spec.ts` run in serial mode, so one failure skips the rest of the file. Every skipped test was rerun on its own, except the compliance-status tests that cannot pass on `main`.

**Combined: 112 of 116 tests pass. The 4 that do not are all compliance-status-svc.**

### By test file (full run, then reruns)

| File | Full run | After reruns |
|---|---|---|
| api.spec.ts | 12 pass, 1 fail, 18 not run | 30 pass, 1 fail (compliance-status evaluate) |
| block6-7-create.spec.ts | 8 / 8 | 8 / 8 |
| block8-10-create.spec.ts | 13 pass, 1 fail, 5 not run | 19 / 19 |
| console-health.spec.ts | 11 / 11 | 11 / 11 |
| lifecycle-actions.spec.ts | 3 pass, 1 fail, 8 not run | 11 pass, 1 fail (compliance gap) |
| provider-status.spec.ts | 3 / 3 | 3 / 3 |
| ui.spec.ts | 20 pass, 3 fail | 21 pass, 2 fail (compliance-status) |
| zz-tenant-isolation.spec.ts | 7 pass, 2 fail | 9 / 9 |

## By block

| Block | Domain | Services passing | % |
|---|---|---|---|
| 6 | Legal, Corporate & Commercial | 11 / 11 | 100% |
| 7 | Tax & Compliance | 8 / 9 | 89% |
| 8 | Intelligence & Reporting | 7 / 7 | 100% |
| 9 | Security & Trust | 4 / 4 | 100% |
| 10 | Integration & Extensibility | 6 / 6 | 100% |
| | **Total** | **36 / 37** | **97%** |

## By service

Legend:
- **Health**: `/healthz` and `/readyz` through the gateway.
- **API**: reads and writes through the console's `/api/v1`.
- **UI**: the page renders every panel from live reads, with no console errors or failed requests.
- **Create** and **Lifecycle**: done in the browser.
- **Isolation**: another tenant sees none of this tenant's records.
- **Provider**: whether an outside provider is connected.

P = pass, F = fail, — = no dedicated test, Blocked = no provider connected.

| Block | Service | Tests passed | API | Create | Lifecycle | UI | Isolation | Provider | Result |
|---|---|---|---|---|---|---|---|---|---|
| 6 | contract-lifecycle-svc | 4/4 | P | — | — | P | — | n/a | PASS |
| 6 | clause-template-svc | 4/4 | P | — | — | P | — | n/a | PASS |
| 6 | obligation-tracking-svc | 5/5 | — | P | P | P | P | n/a | PASS |
| 6 | board-resolutions-svc | 4/4 | — | — | — | P | P | n/a | PASS |
| 6 | corporate-actions-svc | 4/4 | P | P | — | P | P | n/a | PASS |
| 6 | counterparty-management-svc | 5/5 | — | P | P | P | P | n/a | PASS |
| 6 | purchase-request-svc | 5/5 | — | — | P | P | P | n/a | PASS |
| 6 | purchase-order-svc | 3/3 | — | — | — | P | P | n/a | PASS |
| 6 | spend-controls-svc | 4/4 | P | — | — | P | — | n/a | PASS |
| 6 | vendor-due-diligence-svc | 5/5 | — | — | P | P | P | n/a | PASS |
| 6 | procurement-workflow-svc | 4/4 | — | — | P | P | P | n/a | PASS |
| 7 | tax-rules-svc | 6/6 | P | P | — | P | — | n/a | PASS |
| 7 | tax-determination-svc | 6/6 | P | P | — | P | P | n/a | PASS |
| 7 | vat-gst-svc | 5/5 | — | — | — | P | P | n/a | PASS |
| 7 | corporate-tax-svc | 4/4 | — | P | — | P | P | n/a | PASS |
| 7 | withholding-tax-svc | 4/4 | — | P | — | P | P | n/a | PASS |
| 7 | filing-preparation-svc | 6/6 | P | — | — | P | P | n/a | PASS |
| 7 | filing-tracker-svc | 2/2 | P | — | — | P | — | n/a | PASS |
| 7 | compliance-status-svc | 1/5 | F | — | F | F | — | n/a | **FAIL** |
| 7 | exception-escalation-svc | 4/4 | P | P | P | P | P | n/a | PASS |
| 8 | anomaly-detection-svc | 5/5 | P | P | — | P | P | n/a | PASS |
| 8 | forecasting-svc | 5/5 | P | P | P | P | P | n/a | PASS |
| 8 | compliance-risk-scoring-svc | 4/4 | P | P | — | P | P | n/a | PASS |
| 8 | reconciliation-intelligence-svc | 4/4 | P | P | — | P | P | n/a | PASS |
| 8 | reporting-orchestration-svc | 4/4 | P | P | — | P | P | n/a | PASS |
| 8 | decision-support-svc | 5/5 | P | P | P | P | P | n/a | PASS |
| 8 | migration-integrity-svc | 2/2 | P | — | — | P | P | n/a | PASS |
| 9 | mtls-management-svc | 5/5 | P | P | — | P | P | n/a | PASS |
| 9 | siem-integration-svc | 6/6 | P | P | P | P | P | Blocked | PASS |
| 9 | carta-svc | 7/7 | P | — | P | P | P | Blocked | PASS |
| 9 | key-management-svc | 8/8 | P | P | — | P | P | Blocked | PASS |
| 10 | connectivity-api-bridge-svc | 6/6 | P | P | P | P | P | n/a | PASS |
| 10 | banking-connector-svc | 5/5 | P | P | — | P | P | Blocked | PASS |
| 10 | hris-connector-svc | 6/6 | P | P | — | P | P | Blocked | PASS |
| 10 | tax-authority-interface-svc | 5/5 | P | P | — | P | — | Blocked | PASS |
| 10 | esignature-integration-svc | 5/5 | — | P | — | P | P | Blocked | PASS |
| 10 | external-data-feed-svc | 5/5 | P | P | — | P | P | Blocked | PASS |

The `/admin/compliance` page check and the "create a filing requirement and run an evaluation" test also exercise filing-tracker-svc and exception-escalation-svc. Both fail only at the compliance-status step (the gaps read, and "Evaluation recorded in compliance-status-svc"), so they are counted against compliance-status-svc; the filing-requirement step before it passed.

All 37 services answered `/healthz` and `/readyz` with 200 through the gateway before the run.

## Failures and root causes

### compliance-status-svc (Block 7): blocked by a backend contract change

| Test | Result |
|---|---|
| `compliance-status: evaluate` (api) | `400 status_code is required` |
| `compliance gap: recorded through the form, …` (lifecycle) | gap register read fails |
| `/admin/compliance renders every panel from live reads` (ui) | "compliance-status-svc gaps could not be read" (500) |
| `compliance: create a filing requirement and run an evaluation` (ui) | evaluation refused |

**Root cause:** backend commit `207afd79` (2026-11-18, "Align to Doc 04 §13.1 ComplianceStatus") rewrote compliance-status-svc on `main`. It now serves only `POST/GET /v1/compliance-status` and `GET/POST /v1/compliance-status/{id}`, which create, read and update a status record (`domain_code`, `status_code`, `evidence_sufficiency_state`). `/evaluate` and `/gaps` are gone. `POST …/evaluate` is routed to *update a record whose id is "evaluate"*, and `GET …/gaps` answers 500.

**Not fixed: a decision is needed.** Either the console follows `main`, replacing Evaluate and the gap register with the status-record API, or the backend restores `/evaluate` and `/gaps`. The gap Resolve action is now offered only where the `blocks-6-10-final` release runs, so the console does not offer an action `main` cannot serve.

### Fixed during this run

| Failure | Root cause | Fix |
|---|---|---|
| Exceptions: create, Escalate and Resolve refused (400 / 404) | Backend `main` moved exception-escalation-svc to `/v1/exceptions`, with its own `exception_type` / `linked_object_type` values and every status move through `POST /v1/exceptions/{id}/status`. The console still sent the old body and offered the old routes. | `6fe718e`: main's create body, type and record-type selects, and the actions Investigate / Escalate / Record escalation / Resolve / Close. The live specs now follow the contract, with the same assertions: the raiser is refused with 403, a second principal resolves, and another tenant reads nothing. |
| `/admin/service-inputs`: 10 failed requests (`/api/backend/ping` 400) | 14 of the page's 37 hard-coded ports predated the December port moves; the dispatch routes accept only registered ports. | `937b610`: ports follow `lib/api/config.ts`, and `tests/service-inputs-ports.test.mjs` fails on the next drift. |
| `/admin/legal`, `/admin/purchase-requests`: a panel "unavailable" (404) | The console calls `/v1/contracts/summary` and `/v1/purchase-requests/summary`, which `main` serves but the older `zm` build did not. | The stack was rebuilt from `main`. No console change was needed. |
| Provider guard: "banking-connector-svc has new outbound callers" | On `main`, banking-connector-svc reads currency rules from `currency-registry-svc` (BR-01b), which is a platform service, not a bank. | `internal/currency/client.go` was added to the platform-client allowlist, with its reason. |
| Lifecycle guard: routes missing in the release backend | Since PR #267, `main` carries the Blocks 6–10 fixes, and some services were redesigned there afterwards. | Untagged actions are checked against `main`, and tagged ones against their release. |

### Load-sensitive tests

`mtls-management: issue a certificate`, `security: rotating a key …`, `esignature: create a signature profile …` and `bridge: a refused submit …` each failed once, only while a second test process or page loads were running against the same stack. Each one waits 5 s for a validation message. Every one of them passed when rerun on a quiet stack (above).

`banking-connector: the request form takes its account from treasury-svc` passed in the full run and failed in one rerun. The form lists the entity's bank accounts from treasury-svc (Block 2 Finance), which the `zm` stack does not run. The gateway takes about 8 s to answer 502 for it, so the test's 15 s window is borderline. banking-connector-svc's own API, create and isolation tests all pass.

## Backend defects found on `main`

Not pushed. All are on the local backend branch `fix/blocks-7-compliance-evaluate-gaps` (on `c2c2611b`); patch: `E:\zaudit\patches\2026-12-15-backend-main-blocks7-branch.patch`. The first two were found in the first run; the rest came after it.

- compliance-status-svc: `/evaluate`, `/evaluations` and the gap register restored beside `main`'s ComplianceStatus record (the gap's author cannot resolve it); create and list now set the tenant for RLS; reading a record no longer panics (nil pointer); a stale `expected_version` is 409, not 500.
- corporate-tax-svc: a return without `accounting_period_start`, `accounting_period_end` or `effective_from` was 500 (SQLSTATE 22007 at the insert); it is now 400 naming the field.
- esignature-integration-svc: a DocuSign adapter (OAuth JWT grant, eSignature REST v2.1), enabled with `ESIGN_PROVIDERS=DOCUSIGN` and `DOCUSIGN_*` credentials. A caller's SENT/DELIVERED/SIGNED is now checked against DocuSign before it is recorded (409 when ahead of the provider, 502 when DocuSign cannot be asked).

The first run's two:

1. **compliance-status-svc migration `000003_compliance_status.up.sql` fails on every fresh database.** `'cstat-' || md5(…)::uuid` casts before concatenating, so text is inserted into a uuid column. `000001` always creates the legacy table, so the data copy always runs. The whole migration rolls back, so the `compliance_status` table is never created. **Fix:** `md5(status_id::text || tenant_id::text)::uuid`.
2. **exception-escalation-svc never returns escalation records.** `ListEscalationRecords` queries the bare pool without `setRLS`, and `escalation_records` has `FORCE ROW LEVEL SECURITY`, so the list is always empty. It fails closed: no other tenant's data is exposed. **Fix:** read in the caller's tenant inside a transaction, as `FindEscalationRecordByID` does. Verified live: the record is listed, and another tenant gets an empty list. `go vet` and `go test ./...` pass.

On this stack, the first was applied only to the test database and the second is in the rebuilt image.

## Outside providers (not connected)

| Service | Provider | State |
|---|---|---|
| tax-authority-interface-svc | Tax authority (HMRC or another) | Adapter off by default (`tax_authority_adapter_not_configured`, 503); submissions stay PENDING |
| siem-integration-svc | SIEM (Splunk, Sentinel, Datadog, syslog) | No delivery client; events are recorded only |
| carta-svc | Service identity (mutual TLS) | No mTLS listener; callers are not identified by certificate |
| key-management-svc | Key vault / KMS | Own registry only; an ARN is recorded, not checked |
| banking-connector-svc | Bank / open banking | Records what is submitted; nothing is fetched from a bank. On `main` it also needs `currency-registry-svc`, which `zm` does not run |
| hris-connector-svc | HRIS (Workday, SuccessFactors, ADP) | No adapter; sync refused with 503 |
| esignature-integration-svc | E-signature (DocuSign, Adobe Sign) | Profiles recorded; sending an envelope is refused with 503 |
| external-data-feed-svc | Market data | Subscriptions recorded; data is pushed in by callers |

Each service's page states this beside its records (`lib/provider-status.ts`). None of these is reported as passed for its provider feature.

## Other checks

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | 0 errors |
| ESLint | 0 errors (93 warnings, all pre-existing) |
| Node tests (`node --test components/assistant/state.test.mjs tests/*.test.mjs`, release = backend-final, main = `c2c2611b`) | 356 pass, 0 fail, 9 skipped (opt-in HTTP tests) |
| Vitest | 631–633 pass. `AssistantWidget` and `LoginForm` tests failed intermittently under load and pass on their own; both are outside Blocks 6–10 and unchanged here. |
| Production build | Pass |

## Pending (updated)

1. **DocuSign sandbox credentials** to switch on envelope sending (esignature-integration-svc).
2. **Backend branch** `fix/blocks-7-compliance-evaluate-gaps` (8 commits on `c2c2611b`, local) to be reviewed and pushed by the backend owners.
3. **Outside providers:** the other 7 services listed above.
4. **`currency-registry-svc`** on the verification stack, for banking-connector-svc on `main`.
5. **A full rerun** of all 116 Playwright tests on the updated stack (only the 32 Tax & Compliance tests were rerun).

### Pending at the first run (kept for history)

1. **Decision on compliance-status-svc:** follow `main`'s status-record API, or restore `/evaluate` and `/gaps`.
2. **Backend patch:** the two defects above, for the backend owners (exception-escalation and compliance-status were last changed by `207afd79` / `e38692b5`).
3. **Outside providers:** connect the 8 services above.
4. **`currency-registry-svc`** on the verification stack, for banking-connector-svc on `main`.
5. **Push and PR** of `fix/blocks-8-10-frontend` (local commits `6fe718e`, `937b610` and this report): waiting for approval.
