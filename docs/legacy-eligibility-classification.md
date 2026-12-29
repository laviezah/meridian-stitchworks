# Legacy Account Eligibility Classification Report

**Status:** Advisory analysis only. The proposed Option A grandfathering rules are **not activated**. No customer records were modified. No database, Supabase project, production environment, DNS or domain configuration was accessed or changed. No push, deploy or public release was performed.

**Source:** Private legacy CSV supplied for this review, stored outside the repository in the dated private backup folder; filename `legacy-verification-review-2026-12-28.csv`.

**Source integrity:** 300 data rows, 26 columns, 168,690 bytes, SHA-256 `7f4899c472e8cefb7ca8a2ff5959f9aaef87f492a0dec551364aac21d29fb6ba`.

**Prepared:** 29 December 2026 (Pakistan Standard Time).

**Handling:** This report contains aggregate counts and non-identifying date ranges only. It contains no email addresses, phone numbers, postal addresses, customer or owner names, business names, account IDs, or other personal/identifying values. The source CSV remains private and access-controlled.

---

## 1. Executive summary

- The extract contains **300 accounts**, not the 279 referenced in the review brief. It also contains **186 accounts with orders**, not 184; **175 provisional identity groups with orders**, not 173; and **29 accounts without an identity group**, not 27. The differences are small but material: the brief's 184 happens to match only the `no_record` verification subset with orders, not the total with-orders count. The file itself is the authoritative source for this report; the discrepancy must be reconciled before any policy or production use.
- Applying the proposed Option A rules to the CSV fields yields:
  - **251 accounts excluded/test-scoped** (`EXCL-T`, 83.7%),
  - **49 accounts review-required** (`REV-A`, 16.3%),
  - **0 accounts grandfathered-eligible** (`ELIG-G`, 0.0%),
  - **0 accounts unclassifiable** (`UNK`, 0.0%).
- **No account meets the substantive eligibility criteria.** Every row has either `test_created` provenance (251) or `uncertain` provenance (49). There is no verified/legacy customer provenance, and `verification_status` contains only `no_record` (289) and `pending` (11) — no verified or confirmed value. The zero eligible count is therefore a data-availability and evidence finding, not a finding that no legitimate customers exist.
- **186 accounts have at least one order.** Of those, **177 are `test_created`** and **9 are `uncertain`**. The 9 uncertain accounts are the only non-test order-bearing accounts in the extract, and all 9 are review-required because they lack a confirmed identity group and an owner email. The remaining 177 order-bearing accounts are synthetic/test-scoped and are excluded from the legacy review.
- **29 accounts have no identity group** (`identity_group_id` and `identity_group_status` blank). All 29 are `uncertain`. Nine have one order each; 20 have no orders. This is the special-attention group described in the brief, but the actual count is 29, not 27.
- **32 accounts have no owner email/name**, and **26 have no business name/email domain**. All 32 no-email accounts are `uncertain`; 29 of them also have no identity group, while 3 have an identity group but no email. All 26 no-business-name accounts are `uncertain`, have no identity group, and 9 of them have one order.
- **Four accounts have a confirmed identity group.** Three are `test_created` (two with orders, one with zero orders) and one is `uncertain` (zero orders, no email). All four have `no_record` verification status. A confirmed identity group alone is not sufficient for eligibility without verified ownership and a qualifying pre-cutoff order relationship.
- **The data strongly resembles a synthetic/test fixture.** All 300 accounts were created between 25 and 28 December 2026, all provenance values are `test_created` or `uncertain`, all event/material-change counts are zero, `events_json` is empty for every row, and there is no decision history (`decided_at`, `decided_by`, and `notes` are blank for all rows). The four-day window and the absence of any verified/legacy provenance are inconsistent with a production legacy customer base.
- **Recommendation:** do not activate grandfathering and do not modify any records. Reconcile the export and the brief's counts; obtain an owner-approved cutoff and evidence standard; run a dry-run classification; place the 49 review-required accounts in an Admin review queue; and keep the 251 test-scoped accounts out of the legacy review. Any implementation should be per-account or explicitly approved batches, with reconciliation and rollback, never an automatic consolidation or bulk backfill.

---

## 2. Source, method and limitations

### 2.1 Source and reading method

- The CSV was read locally, in full, with a standard CSV parser. It was not modified, filtered, sorted in the source, or written back.
- Aggregates were computed from the parsed fields. No database query, Supabase request, production deployment or external customer-data source was used.
- The report uses only counts, bucket totals, and non-identifying date ranges. No row-level account identifiers or personal values were copied into this report or into any accompanying output.
- The source is a snapshot. It may be stale, partial, or filtered. Nothing in this report should be read as a live reconciliation against production tables.

### 2.2 Fields used for classification

The classification uses the CSV's own analytical fields, in this order of authority:

1. `provenance` and `provenance_basis` — primary discriminator between synthetic/test data and uncertain origin.
2. `verification_status` — must be a verified/confirmed value for eligibility; `no_record` and `pending` cannot qualify.
3. `identity_group_id` and `identity_group_status` — identity evidence; blank, provisional, or confirmed.
4. `order_count`, `latest_order_at`, and `account_created_at` — order-history and date evidence.
5. `event_count`, `material_change_count`, and `events_json` — decision/material-change evidence; observed as zero/empty throughout.
6. `decided_at`, `decided_by`, `reason`, and `notes` — prior-decision evidence; observed as blank except 11 `new_signup` reason values.
7. `classification` and `proposed_status` — prior labels, used only as a consistency check, not as independent evidence.

### 2.3 Limitations

- There is **no cutoff field, policy field, legacy flag, or eligibility field** in the CSV. A cutoff must be supplied by the business owner before any eligibility determination can be final.
- There is **no orders table, customer table, identity-verification table, or audit table** available for this review. `order_count` and `latest_order_at` cannot be validated against source orders.
- There is **no verified/confirmed value** in `verification_status`, and no non-test/non-uncertain value in `provenance`. This is the single largest reason the eligible count is zero.
- The CSV contains personal and contact data. This report deliberately excludes all values. The presence of 268 non-blank emails, 268 non-blank owner names, 3 rows with phone/address data, and 274 non-blank business names means the source must remain access-controlled and must not be copied into general reports, tickets, or logs.
- The report classifies accounts from the CSV's descriptive fields. It does not determine legal identity, ownership, consent, or contractual status. Those determinations require verified records and human review.

---

## 3. Eligibility rules and criteria (proposed Option A)

The following rules are a proposal for the business's recommended grandfathering approach. They are **not active**, and no account has been grandfathered. A rule is satisfied only when the evidence required by that rule is present and documented; a missing field never counts as evidence.

### E0 — Policy status and approval

- Grandfathering is inactive by default.
- Activation requires explicit owner/Admin approval, a named policy version, an approved cutoff, an approved evidence standard, and an approved review process.
- No automatic grandfathering, no automatic consolidation, and no bulk backfill may occur without a separate, recorded approval.

### E1 — Scope

- Scope is limited to accounts in the approved legacy population.
- Synthetic/test-created accounts are excluded from the legacy population.
- Accounts created after the cutoff are outside grandfathering and are handled under normal onboarding/verification.
- The report's 251 `test_created` accounts are out of scope for legacy grandfathering, regardless of order counts.

### E2 — Explicit cutoff

- A single cutoff timestamp, timezone, and cutoff event must be approved. The cutoff event must be defined explicitly — for example, account creation, first order, or identity verification — and the same event must be used consistently.
- If the cutoff or cutoff event is undefined, no account can be classified `ELIG-G`; affected accounts remain `REV-A` pending policy definition.
- The cutoff must be recorded with the policy version and approval reference.

### E3 — Demonstrable existing customer

- An account must be a demonstrably existing customer before the cutoff, supported by verified identity/ownership evidence and a documented account/order relationship.
- A status label alone is insufficient. The verification method, verifier/source, and verification timestamp should be recorded.
- A test-created account, an uncertain-provenance account, or an account with no verifiable identity/order link does not satisfy this rule.

### E4 — Identity and ownership

- A confirmed identity group with a verified owner/contact link is required for `ELIG-G`.
- A provisional identity group, a blank identity group, or an unverified owner/contact link sends the account to `REV-A`.
- The 29 accounts without an identity group require special attention and must not be assumed eligible merely because they have an account or an order.

### E5 — Historical order relationship

- At least one order dated before the cutoff must be linked to the same account/customer.
- `order_count` alone is insufficient; the order record, date, and account/customer link should be evidenced.
- `latest_order_at` must be on or after `account_created_at` (it is for all 186 order-bearing accounts in this extract) and before the cutoff.
- Duplicate, shared, or ambiguous order links must be resolved before eligibility; they do not count as independent historical relationships.
- Historical order relationships must be preserved. No remapping, deletion, or loss of order links is permitted as part of grandfathering.

### E6 — No automatic consolidation or backfill

- Classification produces a recommendation and an audit record; it does not change customer, account, or order records.
- No automatic consolidation, merge, remapping, bulk backfill, or deletion may occur.
- Any consolidation or merge requires separate approval, a documented account-resolution rule, preserved order links, and a rollback plan.

### E7 — Ambiguous identities and missing evidence

- Any missing, contradictory, or ambiguous identity/provenance/order field sends the account to `REV-A` for Admin review.
- Do not infer eligibility from business name, email domain, account name, order count alone, or a confirmed identity group without verified ownership.
- The 29 no-identity accounts, the 32 no-email accounts, and the 26 no-business-name accounts are evidence-gap cases, not eligible cases.

### E8 — Admin review report

- Before any change, an Admin review report must be produced with classification counts, reason codes, account references, evidence summaries, and proposed decisions.
- The report must distinguish substantive eligibility from process approval.
- Reviewers must record decisions, rationale, and timestamps. Bulk actions require explicit selection and approval, not a blanket backfill.

### E9 — Audit and accountability

- Classification, evidence, reviewer, decision, and timestamp must be recorded in an append-only audit log.
- General reports and logs must not contain personal data; restricted PII must be separated and access-controlled.
- Any manual override must be justified and audited.

### E10 — Reconciliation, dry run, and rollback

- A dry run must reproduce source counts exactly before any write.
- Classification totals must reconcile to the source population; a mismatch blocks activation.
- A sample of reviewed accounts should be checked for rule correctness.
- A rollback plan must exist, and any batch must be reversible or limited to accounts with no dependent changes.

### E11 — Privacy, legal, and communications

- Minimize personal data collection and use; restrict access; apply retention and deletion rules.
- Customer outreach, if any, requires separate legal/consent review and must not be part of the automatic classification.
- Do not use this report's counts as marketing or legal assertions.

### E12 — Human decision

- Only an authorized human/Admin role can approve grandfathering, consolidation, or customer communication.
- The system should fail closed: missing evidence means review, not eligibility.

**Definition:** `ELIG-G` means an account meets the substantive criteria in E1–E7 and is recommended for grandfathering, subject to documented Admin confirmation under E8–E12. It does not mean the account has already been grandfathered or that any record has changed.

---

## 4. Classification taxonomy

The final classification is a **mutually exclusive partition** of the 300 accounts. Source categories such as order presence, identity-group status, verification status, and provenance overlap and must not be summed as separate populations.

| Code | Label | Definition | Accounts | Share |
|---|---|---|---:|---:|
| `ELIG-G` | Grandfathered-eligible | Meets E1–E7 substantive criteria; recommended for grandfathering pending Admin confirmation | 0 | 0.0% |
| `REV-A` | Review-required | Cannot establish eligibility; ambiguous provenance/identity/order evidence or missing required evidence; Admin review | 49 | 16.3% |
| `EXCL-T` | Excluded / test-scoped | Synthetic or test-created provenance; not a legacy customer; excluded from legacy review and grandfathering | 251 | 83.7% |
| `UNK` | Unclassifiable | Required fields blank or contradictory such that no classification rule can be applied; source reconciliation required | 0 | 0.0% |
|  | **Total** |  | **300** | **100.0%** |

### 4.1 Review subcodes (`REV-A`)

Subcodes are triage aids, not separate populations. They overlap with order and identity categories.

| Subcode | Condition | Accounts |
|---|---|---:|
| `REV-A1` | Uncertain provenance and no identity group (`identity_group_id`/`identity_group_status` blank) | 29 |
| `REV-A2` | Uncertain provenance and provisional identity group | 19 |
| `REV-A3` | Uncertain provenance and confirmed identity group | 1 |
|  | **Total `REV-A`** | **49** |

All 29 `REV-A1` accounts are also without an owner email; 26 lack a business name/domain. Of the 19 `REV-A2` accounts, 2 lack an email. The 1 `REV-A3` account lacks an email. The 9 `REV-A` accounts with one order are all in `REV-A1`.

### 4.2 Excluded/test subcodes (`EXCL-T`)

| Subcode | Condition | Accounts |
|---|---|---:|
| `EXCL-T1` | `test_created` provenance with 0 orders | 74 |
| `EXCL-T2` | `test_created` provenance with 1 order | 92 |
| `EXCL-T3` | `test_created` provenance with 2+ orders | 85 |
|  | **Total `EXCL-T`** | **251** |

All 251 `EXCL-T` accounts have an owner email and an identity group: 248 provisional and 3 confirmed. Three are `pending` verification and 242 are `no_record`.

### 4.3 Classification precedence

Apply in order; the first matching rule wins:

1. If `provenance` is `test_created` and the basis identifies a synthetic/test owner → `EXCL-T` (subcode by order bucket).
2. Else if `provenance` is `uncertain`, blank, or contradictory → `REV-A` (subcode by identity status: blank → `REV-A1`, provisional → `REV-A2`, confirmed → `REV-A3`).
3. Else if provenance is a non-test/legacy value: require a verified/confirmed `verification_status`, a confirmed identity group with an ID, and qualifying pre-cutoff order evidence. If all pass → `ELIG-G`; if any fail → `REV-A`.
4. Else if required fields are blank or contradictory and no rule can be applied → `UNK`.
5. Otherwise → `REV-A` (do not guess).

The CSV's existing `classification`/`proposed_status` labels agree with this derivation for all 300 rows (251 `Test-created`, 49 `Uncertain`), but they are prior labels, not independent evidence, and must not be used alone.

---

## 5. Per-account classification method

### 5.1 Inputs and decision logic

For each account, read the fields listed in section 2.2 and apply the following steps:

1. **Check provenance first.** If `provenance = test_created` and `provenance_basis` identifies a synthetic test owner, classify `EXCL-T`. Assign `EXCL-T1` for 0 orders, `EXCL-T2` for 1 order, or `EXCL-T3` for 2+ orders. Stop; order count does not override test provenance.
2. **Check uncertainty.** If `provenance` is `uncertain`, blank, or contradictory, classify `REV-A`. Assign `REV-A1` if the identity group is blank, `REV-A2` if provisional, or `REV-A3` if confirmed. Stop; a confirmed identity group does not make an uncertain-provenance account eligible.
3. **Check non-test provenance.** If provenance is a non-test/legacy value, require `verification_status` to be a verified/confirmed value (not `no_record` or `pending`), a confirmed identity group with a non-blank ID, and order evidence. If any requirement fails, classify `REV-A`.
4. **Check order evidence.** Require `order_count >= 1`, a non-blank `latest_order_at`, `latest_order_at >= account_created_at`, and `latest_order_at` before the approved cutoff. If any check fails, classify `REV-A`.
5. **Check for missing/contradictory fields.** If a required field is blank or values conflict, and no rule above applies, classify `UNK`; if the account still needs review, classify `REV-A` with a reason code.
6. **Record reason codes and evidence.** Use codes such as `TEST_PROVENANCE`, `PROV_UNCERTAIN`, `IDENTITY_BLANK`, `IDENTITY_PROVISIONAL`, `VERIFICATION_NO_RECORD`, `VERIFICATION_PENDING`, `NO_ORDERS`, `ORDER_DATE_INVALID`, `CUTOFF_UNSET`, and `FIELD_MISSING`.
7. **Do not use proxies.** Do not infer eligibility from `business_name`, `account_name`, `email_domain`, order count alone, or the presence of a confirmed identity group without verified ownership.
8. **Consistency check.** Compare the derived result with the CSV's `classification`/`proposed_status`. Agreement is useful for data-quality confidence; disagreement would require source review, not automatic override.

### 5.2 Field dictionary and observed values

| Field | Observed values / coverage | Role in classification | Caveat |
|---|---|---|---|
| `account_id` | 300 non-blank, 300 distinct | Internal key only; not printed | Must remain the reconciliation key; never use account name as a key |
| `provenance` | `test_created` 251; `uncertain` 49 | Primary discriminator | No non-test/legacy value; no verified-customer value |
| `provenance_basis` | 251 synthetic-test-owner basis; 32 no-owner-email basis; 17 creation/owner evidence insufficient | Supports provenance; explanatory | Not independent proof; correlated with `provenance` |
| `verification_status` | `no_record` 289; `pending` 11 | Must be verified/confirmed for `ELIG-G` | No positive/verified value; cannot establish identity |
| `identity_group_id` | 271 non-blank, 271 distinct; 29 blank | Identity group presence | Blank means no group; not the same as unverified |
| `identity_group_status` | `provisional` 267; `confirmed` 4; blank 29 | Identity maturity | Provisional is not confirmed; blank is a missing-evidence case |
| `order_count` | 0: 114; 1: 101; 2+: 85; sum 392; max 5 | Order-history indicator | Not validated against an orders table; count alone is not eligibility |
| `latest_order_at` | 186 non-blank; 114 blank | Order date evidence | Consistent with `order_count`; no orders table; range only 25–28 Dec 2026 |
| `account_created_at` | 300 non-blank | Account date evidence | Range only 25–28 Dec 2026; not sufficient alone |
| `event_count` | 0 for all 300 | Decision/material-change evidence | No events; cannot infer history |
| `material_change_count` | 0 for all 300 | Material-change evidence | No changes recorded; cannot infer history |
| `events_json` | `[]` for all 300 | Event evidence | Empty; no audit trail |
| `decided_at` / `decided_by` | Blank for all 300 | Prior-decision evidence | No decision trail |
| `reason` | `new_signup` for 11; blank for 289 | Signup reason only | Not eligibility evidence |
| `notes` | Blank for all 300 | Reviewer notes | No notes |
| `classification` / `proposed_status` | 251 `Test-created` / 49 `Uncertain`; consistent with derived result | Prior labels; consistency check only | Not independent evidence; may be stale |
| `owner_email` / `owner_name` | 268 non-blank, 268 distinct each; 32 blank | Contact/identity linkage | Email is not proof of identity; PII excluded from this report |
| `email_domain` | 274 non-blank, 4 distinct; 26 blank | Domain context only | Domain is not identity; 4 shared domains do not imply same customer |
| `phone` / `address` | 3 rows non-blank; 297 blank | Contact data only | PII; not used for classification; values excluded |
| `business_name` | 274 non-blank, 274 distinct; 26 blank | Label only | Not identity; blank in 26 accounts |

### 5.3 Worked logic examples (generic, not specific accounts)

| Generic profile | Classification | Why |
|---|---|---|
| `provenance=test_created`, basis says synthetic test owner, any order count | `EXCL-T` / `EXCL-T1`–`T3` | Synthetic/test provenance is disqualifying for legacy review |
| `provenance=uncertain`, identity group blank, 0 or 1 order | `REV-A` / `REV-A1` | Origin and identity are unestablished; no eligibility evidence |
| `provenance=uncertain`, identity group provisional, 0 orders | `REV-A` / `REV-A2` | Identity is provisional, not confirmed |
| `provenance=uncertain`, identity group confirmed, 0 orders | `REV-A` / `REV-A3` | Confirmed group is not enough without verified ownership and qualifying order evidence |
| Non-test/legacy provenance, verified/confirmed status, confirmed identity group, 1+ pre-cutoff orders | `ELIG-G` (pending Admin confirmation) | All substantive criteria met, subject to policy/process |
| Non-test/legacy provenance but `no_record` or `pending` verification | `REV-A` | Verification evidence missing |
| Non-test/legacy provenance, confirmed identity, but no orders or order date after cutoff | `REV-A` | No qualifying historical order relationship |
| Required field blank or contradictory | `UNK` or `REV-A` with reason code | Do not guess; reconcile source |

### 5.4 Rows that cannot be classified

- **Unclassifiable (`UNK`): 0.** Every row has a `provenance` value and a prior classification label, so a rule can be applied.
- **Review-required due to missing evidence: 49.** This includes 29 with no identity group, 32 with no owner email/name, and 26 with no business name/domain. These are evidence gaps, not unclassifiable rows.
- **Excluded/test-scoped: 251.** These are classifiable as out of scope, not as review candidates.
- If a future export contains blank/contradictory `provenance`, or a non-test value without enough evidence, the method would produce `UNK` or `REV-A`; the current file has no such rows.

---

## 6. Aggregate results

### 6.1 Counts by classification

| Classification | Accounts | Share | With orders | Without orders | Order rows | Provisional | Confirmed | No identity group |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `ELIG-G` | 0 | 0.0% | 0 | 0 | 0 | 0 | 0 | 0 |
| `REV-A` | 49 | 16.3% | 9 | 40 | 9 | 19 | 1 | 29 |
| `EXCL-T` | 251 | 83.7% | 177 | 74 | 383 | 248 | 3 | 0 |
| `UNK` | 0 | 0.0% | 0 | 0 | 0 | 0 | 0 | 0 |
| **Total** | **300** | **100.0%** | **186** | **114** | **392** | **267** | **4** | **29** |

Reconciliation: `0 + 49 + 251 + 0 = 300`. Order-bearing: `0 + 9 + 177 + 0 = 186`. Order-free: `0 + 40 + 74 + 0 = 114`. Order rows: `0 + 9 + 383 + 0 = 392`. Provisional: `0 + 19 + 248 + 0 = 267`. Confirmed: `0 + 1 + 3 + 0 = 4`. No identity group: `0 + 29 + 0 + 0 = 29`.

### 6.2 Counts by order-count bucket and identity-group status

**Order-count buckets (all accounts):**

| Bucket | Accounts | Share |
|---|---:|---:|
| 0 orders | 114 | 38.0% |
| 1 order | 101 | 33.7% |
| 2+ orders | 85 | 28.3% |
| **Total** | **300** | **100.0%** |

Total order rows across accounts: **392**. Maximum `order_count`: 5. These are account-level counts, not a validated order-line count.

**Identity-group status (all accounts):**

| Status | Accounts | Share |
|---|---:|---:|
| Provisional | 267 | 89.0% |
| Confirmed | 4 | 1.3% |
| Blank / no group | 29 | 9.7% |
| **Total** | **300** | **100.0%** |

**Verification status (all accounts):**

| Status | Accounts | Share |
|---|---:|---:|
| `no_record` | 289 | 96.3% |
| `pending` | 11 | 3.7% |
| **Total** | **300** | **100.0%** |

**Provenance (all accounts):**

| Provenance | Accounts | Share |
|---|---:|---:|
| `test_created` | 251 | 83.7% |
| `uncertain` | 49 | 16.3% |
| **Total** | **300** | **100.0%** |

### 6.3 Overlap analysis

The following tables show how the categories overlap. They are not disjoint populations. The final classification in section 6.1 is the only disjoint partition used for totals.

**Table A — Order presence × identity-group status**

|  | Provisional | Confirmed | No identity group | Total |
|---|---:|---:|---:|---:|
| With orders | 175 | 2 | 9 | 186 |
| Without orders | 92 | 2 | 20 | 114 |
| **Total** | **267** | **4** | **29** | **300** |

**Table B — Verification status × identity-group status**

|  | Provisional | Confirmed | No identity group | Total |
|---|---:|---:|---:|---:|
| `no_record` | 258 | 4 | 27 | 289 |
| `pending` | 9 | 0 | 2 | 11 |
| **Total** | **267** | **4** | **29** | **300** |

**Table C — Provenance × order-count bucket**

| Provenance | 0 orders | 1 order | 2+ orders | Total |
|---|---:|---:|---:|---:|
| `test_created` | 74 | 92 | 85 | 251 |
| `uncertain` | 40 | 9 | 0 | 49 |
| **Total** | **114** | **101** | **85** | **300** |

**Table D — Final classification × identity-group status**

| Classification | Provisional | Confirmed | No identity group | Total |
|---|---:|---:|---:|---:|
| `ELIG-G` | 0 | 0 | 0 | 0 |
| `REV-A` | 19 | 1 | 29 | 49 |
| `EXCL-T` | 248 | 3 | 0 | 251 |
| `UNK` | 0 | 0 | 0 | 0 |
| **Total** | **267** | **4** | **29** | **300** |

**Table E — Final classification × order-count bucket**

| Classification | 0 orders | 1 order | 2+ orders | Total |
|---|---:|---:|---:|---:|
| `ELIG-G` | 0 | 0 | 0 | 0 |
| `REV-A` | 40 | 9 | 0 | 49 |
| `EXCL-T` | 74 | 92 | 85 | 251 |
| `UNK` | 0 | 0 | 0 | 0 |
| **Total** | **114** | **101** | **85** | **300** |

**Table F — Final classification × verification status**

| Classification | `no_record` | `pending` | Total |
|---|---:|---:|---:|
| `ELIG-G` | 0 | 0 | 0 |
| `REV-A` | 47 | 2 | 49 |
| `EXCL-T` | 242 | 9 | 251 |
| `UNK` | 0 | 0 | 0 |
| **Total** | **289** | **11** | **300** |

**Key overlap findings:**

- **Orders vs no orders:** 186 with orders vs 114 without. The 186 is not an eligibility population: 177 are `test_created` and 9 are `uncertain`.
- **Identity groups:** 271 accounts have an identity group (267 provisional, 4 confirmed); 29 have none. The 29 are a subset of the 49 uncertain accounts, not a separate population.
- **Provisional vs confirmed:** 267 provisional vs 4 confirmed. Of the 4 confirmed, 3 are `test_created` and 1 is `uncertain`; 2 have orders and 2 do not.
- **With vs without identity group:** 177 order-bearing accounts have an identity group (175 provisional + 2 confirmed); 9 order-bearing accounts have none. Among order-free accounts, 94 have an identity group (92 provisional + 2 confirmed) and 20 have none.
- **Test-created vs uncertain:** 251 vs 49. Of the 251 test-created accounts, 177 have orders and 74 do not. Of the 49 uncertain accounts, 9 have orders and 40 do not.
- **No-record vs pending:** 289 vs 11. Of the 186 order-bearing accounts, 184 are `no_record` and 2 are `pending`. The brief's 184 therefore matches the `no_record`-with-orders subset, not the total.
- **Classification vs evidence:** all 49 `REV-A` accounts are uncertain-provenance; 29 lack an identity group, 19 are provisional, and 1 is confirmed. All 251 `EXCL-T` accounts are test-created; 248 are provisional and 3 are confirmed.
- **No double-counting:** the 29 no-identity accounts are included in the 49 `REV-A` total; the 32 no-email accounts include 29 no-identity accounts plus 3 accounts with an identity group; the 26 no-business-name accounts are a subset of the 29 no-identity accounts.

### 6.4 Special-attention groups

| Group | Accounts | With orders | Without orders | Notes |
|---|---:|---:|---:|---|
| No identity group | 29 | 9 | 20 | All `uncertain`; all 29 lack email/name; 26 lack business name/domain; 9 have exactly one order |
| No owner email/name | 32 | 9 | 23 | All `uncertain`; 29 have no identity group, 3 have an identity group; 9 have one order |
| No business name/domain | 26 | 9 | 17 | All `uncertain`; all have no identity group; 9 have one order |
| Confirmed identity group | 4 | 2 | 2 | 3 `test_created` (2 with orders, 1 zero) and 1 `uncertain` (zero orders, no email); all `no_record` |
| Uncertain with one order | 9 | 9 | 0 | All have no identity group and no email; all `REV-A1`; the only non-test order-bearing accounts |
| Test-created with orders | 177 | 177 | 0 | 92 with one order, 85 with 2+; all `EXCL-T` |
| Test-created without orders | 74 | 0 | 74 | All `EXCL-T1` |
| Uncertain without orders | 40 | 0 | 40 | All `REV-A`; 40 zero-order review accounts |

The 9 uncertain-with-one-order accounts are the highest-priority review group because they are the only non-test accounts with any order evidence, but they still lack a confirmed identity group, an owner email, and verified ownership. They should not be grandfathered automatically.

### 6.5 What the counts do and do not mean

- The counts describe this CSV snapshot only. They are not a live count of customers, orders, or eligible accounts.
- 186 accounts with orders is not 186 grandfathered customers. 177 are test-scoped; 9 are review-required.
- 267 provisional identity groups is not 267 verified customers. Provisional status is not confirmation.
- 29 accounts without an identity group is a data-gap/special-review group, not a separate population and not an eligibility category.
- 0 `ELIG-G` means the CSV contains no account with the required evidence under the proposed rules. It does not mean no legitimate customers exist, and it must not be published as a business result.
- The brief's 279/184/173/27 figures do not reconcile to this file's 300/186/175/29. Use the file for this report and reconcile before any production decision.

---

## 7. Data-quality caveats

| # | Caveat | Evidence / count | Impact on classification | Recommended handling |
|---|---|---|---|---|
| 1 | Row-count and count mismatch vs the review brief | File has 300 accounts; brief says 279. File has 186 with orders vs brief 184; 175 provisional with orders vs 173; 29 no identity group vs 27. The brief's 184 matches only `no_record` with orders (184). | The population is not definitively the 279-account set; totals and percentages may not match expectations. | Reconcile source extract, filters, dedupe, and brief before any policy decision. Treat the file as authoritative only after reconciliation. |
| 2 | No verified/confirmed verification status | `no_record` 289; `pending` 11; no verified/confirmed value. | No account can satisfy the identity/verification criterion for `ELIG-G`. | Obtain a verified status/source/timestamp field or a documented verification evidence table. Do not treat `pending` as verified. |
| 3 | No non-test/legacy provenance | `test_created` 251; `uncertain` 49; no legacy/customer provenance. | No account can satisfy the non-test provenance criterion. | Produce a corrected export with a provenance enum that includes verified/legacy sources, or an evidence reference. |
| 4 | 29 accounts without an identity group | 29 blank `identity_group_id`/`identity_group_status`; all `uncertain`; 9 with one order, 20 with none. | These are `REV-A1` review accounts; special attention required. They are not eligible and not a separate population. | Review individually or in a defined queue; verify identity/ownership or document why the account cannot be verified. |
| 5 | 32 accounts without owner email/name | 32 blank `owner_email`/`owner_name`; all `uncertain`; 29 no identity group, 3 with an identity group; 9 with one order. | Contact/identity linkage is incomplete; 9 review accounts have order evidence but no email. | Identify a safe verification/contact route; do not infer identity from other fields. Respect privacy/consent. |
| 6 | 26 accounts without business name/domain | 26 blank `business_name`/`email_domain`; all `uncertain`; all no identity group; 9 with one order. | Labels are missing; account name/domain cannot be used as identity. | Use internal account IDs for review; do not infer from missing labels. |
| 7 | Contact/phone/address coverage is low | 268 non-blank `owner_email` (268 distinct) and 268 non-blank `owner_name` (254 distinct); 32 blank each; 274 non-blank `email_domain` (4 distinct); only 3 rows have phone/address; 297 blank. | Most accounts lack contact details; email is not proof of identity; 4 shared domains do not imply a shared customer; repeated owner names are not proof of duplicate accounts. | Restrict PII; use a verified contact/identity process; do not use domain sharing or name repetition as a match rule. |
| 8 | No decision, event, or material-change history | `decided_at`/`decided_by`/`notes` blank for all 300; `reason` is `new_signup` for 11 and blank for 289; `events_json` is `[]` for all 300; `event_count`/`material_change_count` are 0 for all 300. | Cannot infer prior decisions, appeals, material changes, or grandfathering history. All classifications rely on current descriptive fields only. | Add an audit/history source or require a fresh review. Do not treat zero events as evidence of no history. |
| 9 | Very narrow date window; no pre-window history | Accounts created 25–28 Dec 2026 (30 on 25th, 106 on 26th, 136 on 27th, 28 on 28th). Latest order dates per account: 8 on 25th, 77 on 26th, 97 on 27th, 4 on 28th. No order precedes account creation. | A four-day window is implausibly narrow for a legacy base and is consistent with test/synthetic data. Cannot support a pre-2026-12-25 legacy cutoff analysis. | Confirm the extract's time range and whether earlier history was excluded. Do not use this window as the policy cutoff. |
| 10 | Order counts are unvalidated | Sum 392 order rows; max 5; 186 accounts with orders have `latest_order_at`; 114 zero-order accounts have blank `latest_order_at`. No orders table was available. | Counts are internally consistent but not verified against source orders; duplicates/shared orders or missing orders could change totals. | Reconcile against the orders table; define whether counts are account-level or line-level; resolve duplicate/shared order links. |
| 11 | Names/labels are not unique keys | `account_name` 300 non-blank but only 292 distinct (8 rows share a label); `owner_email` 268 non-blank and 268 distinct; `owner_name` 268 non-blank but 254 distinct (14 repeated values); `business_name` 274 non-blank and 274 distinct; `identity_group_id` 271 non-blank and 271 distinct; `account_id` 300 distinct. | `account_name` and `owner_name` must not be used as keys; business name/email may still be non-unique in live data. | Use `account_id` as the reconciliation key; investigate duplicate labels separately. |
| 12 | Prior labels agree but are not independent evidence | `classification`/`proposed_status`: 251 `Test-created`, 49 `Uncertain`; derived result agrees 300/300. | Useful consistency check; not proof of eligibility or of the absence of other issues. | Keep labels as metadata; require source/evidence review for any change. |
| 13 | Synthetic/test-fixture signals | All provenance is `test_created` or `uncertain`; all events/material changes zero; no decision history; four-day creation/order window; account names carry test-fixture-style labels. | The file is unlikely to represent a production legacy customer base; counts should not be used for business forecasting or policy activation. | Use a production-approved extract with verified provenance/identity/order data; label the current file as a test/audit fixture if confirmed. |
| 14 | No cutoff or policy field | No cutoff, legacy flag, eligibility flag, or policy version in the CSV. | A cutoff cannot be applied; `ELIG-G` is zero because evidence is missing, not because a cutoff was tested. | Owner must approve a cutoff and policy version before classification. |
| 15 | No database/orders-table validation | This review was read-only on the CSV; no Supabase/DB access. | The CSV may be stale, partial, or filtered; production counts may differ. | Reconcile against approved production extracts with authorization; never infer live state from this file. |
| 16 | Personal data present in source | 268 non-blank emails/names, 274 non-blank domains, 3 phone/address rows, 274 business names. This report excludes all values. | PII handling and access control are required; any copy into general reports/tickets is a risk. | Keep source access-controlled; use aggregate reports; restrict PII tables/logs; apply retention/deletion. |

---

## 8. Implementation implications

The following are requirements for any future implementation. They are not claims about the current schema, and no code, migration, policy, or record was changed.

### 8.1 Policy and configuration

- Create a versioned policy record (for example, `legacy_policy`) with: policy ID, option (A), scope, cutoff timestamp, timezone, cutoff event, evidence standard, approval reference, status (`inactive`/`active`), effective dates, and owner/Admin approver.
- Default the policy to inactive. Only an authorized Admin role can activate or change it. Do not hardcode a cutoff in application code.
- Record the policy version on every classification and decision so results remain reproducible.
- Use separate test/staging and production policy records; a test fixture must never activate production grandfathering.

### 8.2 Evidence and data model

- Store or derive, at account level: stable account/customer ID, identity-group ID/status, verification status, verification method, verified-at timestamp, provenance, provenance evidence reference, account-created timestamp, first/qualifying order timestamp, and order count (or a source query).
- Prefer deriving order facts from the orders table over trusting a denormalized `order_count`. If a snapshot count is used, record its source, timestamp, and reconciliation status.
- Record classification version, reason codes, evidence summary, reviewer, decision, and timestamps in a review/audit table. Keep the classification result separate from the customer/order records.
- Preserve `account_id`/`customer_id` and all order foreign keys. Do not remap or delete order links during grandfathering. Any consolidation must use a documented canonical-account rule and preserve every order's relationship, with an audit trail.
- Use append-only audit records; avoid mutable audit fields. Restrict PII to a separate, access-controlled store or columns; general reports should contain IDs, reason codes, and counts only.

### 8.3 Classification engine and Admin review queue

- Implement a deterministic, versioned classification function/view that reads source evidence and outputs one final classification plus reason codes. It must be idempotent and safe to re-run.
- Run in dry-run/shadow mode first; write only to a review table, never directly to customer/order tables.
- Provide an Admin review queue with filters for `REV-A1`–`REV-A3`, missing identity/email/order evidence, and priority groups (for example, the 9 uncertain accounts with one order).
- Support per-account decisions and explicitly selected bulk actions only. No blanket "approve all", automatic consolidation, or bulk backfill.
- Require reviewer identity, role, timestamp, rationale, and evidence link. Enforce separation of duties where appropriate.
- Block action if reconciliation fails, if the policy is inactive, or if required evidence is missing.

### 8.4 Database, RLS, and security requirements

- Enable RLS on policy, classification, review, and audit tables. Use Admin-only policies for writes/review; customer-scoped reads only for the user's own data; staff roles as explicitly defined.
- Revoke direct INSERT/UPDATE/DELETE grants from `anon`/`authenticated` where writes must go through controlled functions; use `SECURITY DEFINER` functions with `auth.uid()`/role checks and `service_role` only for tightly controlled batches.
- Add constraints/triggers to prevent: policy activation without approval; classification changes outside the approved function; updates to order customer/account links; deletion of historical orders; and unlogged classification changes.
- Make the audit log insert-only and immutable where possible; log access to restricted PII.
- Test RLS for Customer, Staff, Manager, Admin, anon, and service-role paths, including cross-tenant/account isolation and direct-write denial.
- Do not place PII in general logs, error messages, queue payloads, or exported reports.

### 8.5 Order-relationship preservation

- Treat historical order relationships as immutable evidence. Grandfathering must not delete, rewrite, or reassign orders to obscure provenance.
- If duplicate/merged accounts are ever approved, map every order to the canonical account and preserve the original link/reference in an audit table; reconcile order counts before and after.
- Define what "same customer" means (verified identity/ownership), and do not use email domain, business name, or account name alone to merge.
- Keep a rollback path that can restore the prior account/order mapping if a merge is disputed.

### 8.6 Rollout, reconciliation, and rollback

- Use an expand/contract migration approach: add policy/review/audit structures first, run shadow classification, then enable a limited pilot.
- Reconcile counts before and after each run. For the current file, the expected dry-run partition is 251 `EXCL-T`, 49 `REV-A`, 0 `ELIG-G`, 0 `UNK`; a mismatch blocks activation.
- Review a sample of each subcode, especially `REV-A1` (29) and the 9 order-bearing uncertain accounts. Verify reason codes and evidence links.
- Roll out per account or in explicitly approved small batches, not an automatic bulk backfill. Require a second check for any account with a material order history.
- Keep a rollback plan: disable policy, revert classification/review state, preserve audit records, and confirm order links are unchanged.

### 8.7 Reporting and privacy

- Produce an Admin report with counts, classification/subcodes, reason codes, account references, evidence summaries, and decision status. Keep it aggregate-first; include row-level detail only in the restricted review workspace.
- Do not include emails, phones, addresses, names, or account IDs in general reports, tickets, or logs. If account references are needed, use a non-identifying internal reference or a restricted, access-controlled key.
- Apply retention/deletion rules to the source CSV and any derived tables. Document who can access PII and how access is audited.

### 8.8 Tests and acceptance criteria

- Unit tests for every classification branch, including `EXCL-T` with 0/1/2+ orders, `REV-A1`–`A3`, missing identity/email/business name, zero orders, post-cutoff orders, and contradictory fields.
- Integration tests for idempotency, re-run stability, dry-run vs apply, and no automatic writes to customer/order tables.
- RLS/security tests for Admin-only review, customer isolation, direct-write denial, and audit immutability.
- Reconciliation tests: 251 + 49 + 0 + 0 = 300; 177 + 9 = 186 with orders; 74 + 40 = 114 without; 248 + 19 + 0 = 267 provisional; 3 + 1 + 0 = 4 confirmed; 0 + 29 + 0 = 29 no identity group.
- Acceptance: no account is marked eligible without the required evidence; every review account has a reason code and evidence path; no PII leaks into general reports; no order/customer records are changed by classification; rollback works.

---

## 9. Unresolved decisions requiring owner approval

| # | Decision | Why it matters | Options / notes | Needed before |
|---|---|---|---|---|
| 1 | Which export/population is authoritative: 300-row file or 279-account brief? | The counts differ; policy thresholds, review workload, and reporting depend on the correct population. | Reconcile source systems, filters, dedupe, and the brief's derivation; identify whether 21 rows were added/removed or whether the brief used a different snapshot. | Any classification or policy activation |
| 2 | Exact cutoff: date/time, timezone, and cutoff event (account creation, first order, or identity verification). | The cutoff defines "legacy"; different events produce different populations. | Owner/legal/ops sign-off; document the event and treat it consistently across accounts/orders. | Any `ELIG-G` determination |
| 3 | Definition of "demonstrably existing customer" and acceptable evidence standard. | Determines whether a verified account, confirmed identity group, order record, or combination is sufficient. | Define verification methods, sources, timestamps, and rejection criteria; include legal/privacy review. | Policy design and dry run |
| 4 | Whether zero-order accounts can be grandfathered. | 114 accounts have zero orders; 74 are test-created and 40 uncertain. Including them could expand scope significantly. | Exclude from grandfathering by default; review only if verified/pre-existing relationship evidence exists; owner decision. | Policy scope |
| 5 | Treatment of the 29 no-identity accounts. | These are the special-attention group; 9 have one order, 20 have none. All are uncertain. | Individual/queue review; identity verification; documented exclusion if unverifiable; separate from bulk backfill. | Admin review process |
| 6 | Treatment of the 32 no-email/no-name and 26 no-business-name accounts. | Contact/identity linkage is incomplete; outreach may be impossible or inappropriate. | Use internal IDs/restricted verification; do not infer identity; decide whether to proceed without contact details. | Review workflow and outreach policy |
| 7 | Whether `test_created` accounts are permanently excluded from legacy review or only from this extract. | 251 accounts are test-scoped; some may be test fixtures, others may need separate data cleanup. | Exclude from legacy grandfathering now; handle test-data cleanup as a separate data-management decision. | Data governance |
| 8 | Whether the 4 confirmed identity groups are genuine customer identities or test fixtures. | 3 are `test_created` and 1 is `uncertain`; all have `no_record` verification. A confirmed group alone is not enough. | Verify authenticity; document outcome; do not use as eligibility precedent without verified ownership/orders. | Evidence review |
| 9 | Admin reviewers, roles, SLAs, decision rights, and escalation. | Determines who can review 49 accounts, how ambiguity is resolved, and how overrides are controlled. | Define roles/queues/SLA/separation of duties; include owner/legal/privacy as needed. | Process design |
| 10 | Whether to contact customers before or after grandfathering, and under what consent/communication rules. | Outreach may be required for verification but creates privacy/marketing obligations. | Separate legal/consent review; no automatic contact; channel and content controls. | Any customer communication |
| 11 | Whether the CSV's `classification`/`proposed_status` columns are authoritative, stale, or advisory. | They agree with the derived result 300/300, but they are prior labels and could bias review. | Treat as metadata; require source/evidence review; document ownership and refresh process. | Data governance |
| 12 | Whether `order_count` is authoritative or must be derived from the orders table; how duplicates/shared orders are handled. | 392 order rows across 186 accounts; max 5; no orders table validation. | Reconcile; define account-level vs line-level; resolve duplicates/shared orders before relying on counts. | Classification and reporting |
| 13 | Scope: digitizing only, or also patches/production/wholesale services. | The account base may map to different service lines and eligibility implications. | Define service scope and any exclusions; avoid overbroad grandfathering. | Policy scope |
| 14 | Retention, deletion, audit retention, and PII handling for the source CSV and derived review data. | The source contains personal/contact data; the report is aggregate-only. | Define retention, access, encryption, deletion, and audit requirements; keep PII restricted. | Implementation and compliance |

---

## 10. Recommended next steps (no action taken)

1. **Reconcile the population:** confirm whether the authoritative set is 300 or 279 accounts, and explain the 186/175/29 vs 184/173/27 differences. Identify any missing, duplicate, or filtered rows.
2. **Obtain owner decisions:** approve the cutoff, cutoff event, evidence standard, scope, zero-order treatment, and review/outreach rules from section 9.
3. **Produce a corrected, approved extract:** include verified/legacy provenance, verification status/source/timestamp, identity-group status/ID, and validated order facts; keep PII access-controlled and exclude it from general reports.
4. **Run a dry-run classification:** apply the rules in section 5 without writing to customer/order records; expect 251 `EXCL-T`, 49 `REV-A`, 0 `ELIG-G`, 0 `UNK` for this file; reconcile every count.
5. **Admin review:** place the 49 `REV-A` accounts in a queue, prioritising the 9 uncertain accounts with one order and the 29 no-identity accounts; record reasons, evidence, and decisions. Keep the 251 `EXCL-T` accounts out of the legacy review.
6. **Do not modify records or activate policy** until the population, cutoff, evidence standard, review process, and rollback plan are approved and tested.
7. **Implement only after approval:** versioned policy, classification engine, review queue, audit log, RLS/security controls, order-link preservation, reconciliation, and rollback. Test with synthetic fixtures, then pilot with explicit approval.

---

## Appendix A — Aggregate reconciliation checks

These checks must hold for the current file:

- `251 + 49 + 0 + 0 = 300` accounts.
- `74 + 92 + 85 = 251` `test_created` accounts.
- `40 + 9 + 0 = 49` uncertain accounts.
- `74 + 40 = 114` zero-order accounts.
- `92 + 9 = 101` one-order accounts.
- `85 + 0 = 85` 2+-order accounts.
- `177 + 9 = 186` accounts with orders.
- `74 + 40 = 114` accounts without orders.
- `248 + 19 + 0 = 267` provisional identity groups.
- `3 + 1 + 0 = 4` confirmed identity groups.
- `0 + 29 + 0 = 29` accounts with no identity group.
- `258 no_record + 9 pending = 267` provisional identity-group accounts (Table B column total).
- `4 no_record + 0 pending = 4` confirmed identity groups (all `no_record`).
- `27 no_record + 2 pending = 29` accounts with no identity group.
- `242 + 47 = 289` `no_record` accounts.
- `9 + 2 = 11` `pending` accounts.
- `383 + 9 = 392` total order rows.
- `251 + 49 = 300` provenance partition.

## Appendix B — Reproducibility and PII exclusion

- Source: the private CSV named at the top of this report; SHA-256 and size recorded above.
- Method: local CSV parse; aggregate counts only; no database/Supabase access; no source modification.
- This report intentionally excludes all personal values: no email addresses, phone numbers, postal addresses, names, business names, account IDs, or row-level identifiers. It includes only counts, bucket totals, status labels, and non-identifying date ranges.
- The source remains a private, access-controlled file. Any reuse should be through an approved, aggregate-only process.
- No business rule in this report is activated. The report is a classification analysis and a requirements/options document, not a policy enactment or a record change.

## Appendix C — Classification quick reference

| If the account has... | Classify as | Reason |
|---|---|---|
| `test_created` provenance with synthetic test-owner basis | `EXCL-T` (T1/T2/T3 by order bucket) | Test-scoped, not a legacy customer |
| `uncertain` provenance and no identity group | `REV-A1` | Origin/identity unestablished; special attention |
| `uncertain` provenance and provisional identity group | `REV-A2` | Identity not confirmed |
| `uncertain` provenance and confirmed identity group | `REV-A3` | Confirmed group alone is insufficient without verified ownership/qualifying orders |
| Non-test/legacy provenance, verified/confirmed status, confirmed identity group, 1+ pre-cutoff orders | `ELIG-G` pending Admin confirmation | All substantive criteria met |
| Non-test/legacy provenance but `no_record`/`pending` verification | `REV-A` | Verification evidence missing |
| Non-test/legacy provenance, confirmed identity, but zero orders or order after cutoff | `REV-A` | No qualifying historical order relationship |
| Required field blank/contradictory with no applicable rule | `UNK` or `REV-A` with reason code | Do not guess; reconcile source |
