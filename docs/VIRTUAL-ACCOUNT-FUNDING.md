# Virtual-account wallet funding

## Customer experience

The customer dashboard exposes the customer's virtual-account status and NGN wallet balance. Account details are shown only when a provider-issued account is active. Pending or missing account details are deliberately not represented as usable bank instructions.

Customers should transfer directly from their bank app to the dedicated Boatswain Properties virtual account once the provider has issued and activated it. The wallet is credited only after the incoming transfer has been independently verified.

## Settlement controls

The Node API and Supabase Edge API expose authenticated, customer-scoped account and wallet reads. Wallet balances are calculated from immutable ledger credits and debits, not from browser-submitted amounts.

The settlement service accepts a funding record only when it is in RECEIVED state, belongs to the same customer as its virtual account, is positive NGN, and has not already been settled. The status transition and unique ledger credit run in one serializable database transaction. Repeated settlement calls return the existing ledger entry rather than crediting twice.

No public customer endpoint can create a verified funding record, mark a transfer as settled, or manually credit a wallet.

## Production provider gate

The repository contains the provider-neutral account/funding data model and settlement controls. Live account issuance and inbound transfers are not enabled until Boatswain completes provider onboarding and supplies approved production credentials.

Before enabling a provider adapter, verify:
- Dedicated NGN virtual-account issuance and customer/account mapping.
- Signed webhook verification and direct provider transaction-status confirmation.
- Amount, currency, destination account, transaction reference and final settlement status.
- Duplicate notifications, retries, reversals, reconciliation and dispute handling.
- Secret storage in the hosting environment; never commit provider keys to Git.

Until those steps are completed, the dashboard must continue to show that account issuance is unavailable and instruct customers not to transfer to unofficial account details.
