# Virtual-account and wallet provider contract

This is the provider-neutral contract for customer-specific NGN bank-transfer funding. It is not a live provider integration and does not authorize accepting or crediting real customer money.

## Current implementation

- The Supabase schema contains `VirtualAccount`, `WalletFunding` and ledger linkage.
- `GET /api/me/virtual-account` returns only the signed-in customer's account. An account number is exposed only when a provider-issued account has status `ACTIVE`. Pending/unavailable states explicitly tell the customer not to transfer funds.
- `GET /api/me/wallet` calculates the NGN balance across the complete immutable ledger using the restricted `get_customer_wallet_balance` database function, then returns the 100 most recent entries in integer kobo. The response flags when older entries remain outside the recent-entry window.
- The customer dashboard can print a transaction record for an individual ledger entry. The record clearly identifies itself as a wallet-ledger record, not a bank receipt, tax invoice or proof of a separate contract.
- `public.settle_verified_wallet_funding(p_funding_id)` is an atomic, idempotent database settlement function. It locks the funding row, checks customer/account ownership, active NGN account status and positive amount, changes `RECEIVED` to `SETTLED`, and inserts one immutable `WALLET_FUNDING` credit. Repeated calls return the existing ledger entry.
- The customer dashboard displays the ledger-derived balance and an unavailable-account message when no active provider account exists.
- No account issuance endpoint, provider webhook, withdrawal, or spend capability is deployed. No provider account number is fabricated or displayed.

## Required provider capabilities

The selected Nigerian bank/payment provider must support:

- Issuing a dedicated NGN account number for an authenticated Boatswain customer.
- A stable provider-side account/customer reference.
- Authenticated server-to-server transfer notifications with a documented signature scheme.
- A transaction identifier and enough data to verify destination account, amount, currency and final settlement status.
- Transaction lookup or reconciliation for missed, delayed, duplicated or disputed notifications.
- A documented process for reversals, chargebacks, account closure and failed settlements.

Do not launch if any required capability is missing.

## Proposed provider workflows

### Account issuance

A future authenticated `POST /api/wallet/virtual-account` route must derive the owner from the verified Supabase Auth identity; it must not accept a client-supplied customer ID.

The server must return only the actual provider-issued account name, bank name, account number, currency and status. Never fabricate or derive an account number. Repeated requests must return the existing active account or safely reconcile an in-progress issuance rather than creating uncontrolled duplicates.

### Webhook verification

A future `POST /api/webhooks/virtual-account/:provider` endpoint must:

1. Verify the provider's documented signature against the exact raw request body before trusting any field.
2. Validate event type, final settlement status, destination account reference, NGN currency, positive amount and provider transaction ID.
3. Resolve the account reference to its owner on the server; webhook-supplied customer IDs, email addresses or display names are not proof of ownership.
4. Persist provider event and transaction IDs under unique database constraints.
5. Create a funding record with status `RECEIVED` only after all required provider checks pass.
6. Call `settle_verified_wallet_funding` with the funding-record ID, never with raw webhook data.
7. Return success for an already-processed duplicate without posting a second credit.
8. Record rejected, unmatched, reversed and suspicious events for review; never credit them automatically.

A browser redirect, uploaded receipt or client-side “payment successful” message is never proof of payment.

## Operational safeguards

- Keep provider credentials and webhook secrets in protected Supabase Edge Function secrets only.
- Use TLS, request-size limits, redacted structured logs, rate limits and alerts for signature failures and unmatched transfers.
- Reconcile transfers against the provider's transaction lookup/reporting API.
- Define handling for reversals, chargebacks, duplicate events, partial transfers and transfers to inactive accounts before launch.
- Do not permit withdrawals or spending of unconfirmed funds.
- Keep the ledger append-only. Corrections use compensating entries.

## Release gates

- [ ] Provider selected and official API/webhook documentation reviewed.
- [ ] Business/compliance onboarding completed and live merchant credentials issued.
- [ ] Account issuance endpoint and provider adapter implemented.
- [ ] Signature verification and idempotent webhook processing implemented.
- [ ] Tests cover invalid signatures, duplicate events, wrong destination, wrong currency, zero/negative amounts, replay, concurrent delivery and reconciliation.
- [ ] Staging transfer and reconciliation passed.
- [ ] Production monitoring and support ownership assigned.

Until these gates are met, the dashboard must state that virtual-account details are unavailable and must not instruct customers to transfer to an unofficial account.
