# Boatswain Properties — Finance funding operations

**Status:** implementation procedure for the upgrade branch; not authority to accept live customer funds.  
**Scope:** incoming NGN transfers to a provider-issued Boatswain virtual account and the associated wallet ledger.

## Non-negotiable control

A finance review is not a payment settlement. Staff notes, customer screenshots, bank SMS messages, manual bank-statement matching, and an account credit request must never create a wallet balance.

A wallet credit is posted only by the server-side `settle_verified_wallet_funding` database function after a supported provider adapter has authenticated the provider's webhook/signature, verified the destination virtual account, NGN currency, positive amount, provider transaction identifier and event state, and safely handled duplicate/replayed events.

The Finance workspace deliberately has no "credit wallet", "mark settled", "reverse transfer" or "issue virtual account" control.

## Staff access

| Role | Permitted access |
| --- | --- |
| ADMIN | All staff operations, including finance oversight and role/account administration. |
| FINANCE | Incoming funding dashboard, funding record details, finance review history and append-only review notes; shared enquiry inbox. |
| SALES | Shared enquiry inbox only. |
| CUSTOMER | Own wallet, own virtual-account status and own ledger records only. |

All staff sessions must be authenticated and the staff customer profile must be ACTIVE. Roles are server-controlled; do not grant access by editing browser metadata.

## Incoming transfer review procedure

1. Open the Finance Department workspace and refresh the funding queue.
2. Filter by provider status. `RECEIVED` means the provider event has been recorded but has not yet produced a wallet credit.
3. Compare the provider transaction identifier, receiving virtual account, customer identity, amount and currency against the provider dashboard/settlement statement available to authorised finance staff.
4. Select one review disposition:
   - `MATCHED`: the available statement evidence matches the recorded funding event. This is a review note only; it does not settle the transfer.
   - `INVESTIGATING`: information is incomplete, delayed or inconsistent and requires follow-up.
   - `ESCALATED`: suspected duplicate, wrong destination, mismatch, reversal, fraud concern or provider dispute requires administrator/provider investigation.
5. Enter a reason with enough detail for another reviewer to understand the decision. Add the bank/provider statement reference when available. Do not enter passwords, full card data, OTPs or unnecessary identity data.
6. Review history is append-only. If a review conclusion changes, add a new event; do not edit or delete an earlier event.
7. A customer wallet is updated only after the verified provider settlement path succeeds. The customer-facing wallet ledger and printable ledger record are the record of the resulting credit.

## Status meanings

- `RECEIVED`: provider funding event accepted for verification; not yet credited.
- `SETTLED`: the verified settlement function posted the one-time immutable wallet credit.
- `REJECTED`: the provider event was rejected by the provider adapter or a trusted operational process.
- `REVERSED`: the provider reports a completed reversal; a separate compensating ledger entry and reconciliation process must be implemented and approved before this status is used operationally.

Finance review dispositions (`MATCHED`, `INVESTIGATING`, `ESCALATED`) are separate from provider funding statuses.

## Customer transaction documents

- Before settlement: do not issue a payment receipt. A customer may retain their bank transfer confirmation; Boatswain may provide a clearly labelled enquiry acknowledgement, but it must not state that funds have been received or credited.
- After settlement: the customer can print the wallet ledger transaction record. It identifies the ledger reference, amount, currency, date, direction and description. It is not a bank-issued receipt, tax invoice, plot-allocation certificate or separate contract.
- For property deposits, plot allocation, instalment plans, livestock purchases, rentals and other commercial agreements, issue a separate approved agreement/contract tied to its own transaction and company-authorised terms. A wallet ledger entry alone does not create those rights.

## Exception handling

- Missing transfer: record an `INVESTIGATING` review, preserve the provider/bank reference, and escalate through the approved provider support channel. Do not credit from a screenshot.
- Duplicate provider event: rely on provider-event idempotency and the unique provider transaction constraint; confirm that only one ledger credit exists.
- Wrong destination, wrong currency or amount mismatch: escalate; do not redirect or reassign the funding record in the browser.
- Reversal or chargeback: escalate to an administrator and provider. Do not delete the original ledger credit; implement an approved compensating debit through a separately authorised, audited process.
- Suspected fraud or account takeover: suspend access through the authorised security procedure, preserve audit evidence and follow the incident-response plan.

## Go-live dependencies

Before accepting live transfers, Boatswain must select and contract a Nigerian payment/virtual-account provider; complete merchant/KYC onboarding; configure server-side secrets; implement and test the provider account-issuance adapter and signed webhook verification; apply all reviewed Supabase migrations; test replay, duplicate, delayed, out-of-order, reversal and wrong-account events; reconcile provider settlement reports; configure alerts, backups and incident response; and approve customer-facing terms, privacy notices, fees and support channels.

**Current limitation:** no provider is selected or connected in this branch. No real virtual account is issued by this code, and this document does not authorise customers to transfer funds to any account number.
