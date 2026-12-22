# Customer livestock marketplace and settlement

## Operating rule

The received farm inventory ledger is the sole source of saleable stock. Customer-facing quantities are derived from immutable operational movements; project-brief examples and browser state are never seeded as stock. The customer marketplace is limited at both the API and database layers to active LIVESTOCK, POULTRY and AQUACULTURE assets. Crops, feed inputs and miscellaneous assets are not eligible for customer livestock trades.

## Customer purchase

1. Customer must be signed in with an approved, active CUSTOMER account.
2. The asset must be active and have a recent (24-hour) administrator-approved executable NGN quote. Indicative observations are never executable.
3. The database serializes the asset and customer's wallet-changing trade, checks physical stock and the complete NGN wallet ledger, then commits all records in one transaction.
4. A successful purchase writes a negative operational stock movement, a positive customer-ownership movement, a FARM_TRADE debit to the customer's wallet ledger and an immutable trade record.
5. A unique idempotency key prevents a retry from charging or allocating the same order twice.
6. Acquisition cost remains distinct from the sale price: the inventory movement removes stock at its weighted acquisition-cost basis while the customer ledger records the executed price.

## Customer resale

1. A customer can request sale only against their net owned quantity, less quantities already pending inspection.
2. The request reserves the requested portion of the holding for competing sale requests for up to 24 hours. It does not add stock and does not credit the wallet. Expired requests release the reserved quantity and cannot be accepted at the old price.
3. Boatswain staff must physically inspect the livestock and record a reasoned ACCEPT or REJECT decision.
4. Acceptance is allowed only while the original approved price remains valid. The database then atomically reduces customer ownership, adds the accepted animals to operational inventory, credits the NGN wallet and writes an immutable sale/trade record.
5. Rejection releases the reservation and creates no inventory or wallet movement.
6. The staff review endpoint is administrator-only. All customer trade and sale-request records are inaccessible to browser database roles.

## Four-month care

A customer care plan can be created only for an asset and quantity currently owned by that customer. The database fixes the period at four months and creates monthly itemized cost lines. The customer portal displays the per-month breakdown and the total four-month planned budget. Plans are budgets only; they do not claim that feeding, veterinary treatment, labour or maintenance was actually delivered. Actual service evidence must be recorded separately.

## Release gates

- [ ] CI PostgreSQL regression suite passes, including oversell, insufficient wallet, idempotency, unauthorized RPC, unowned resale, duplicate pending sale reservation, inspection approval/rejection and care-plan ownership.
- [ ] Review migrations `20261222230000_boatswain_customer_farm_trading.sql` and `20261223001000_boatswain_customer_farm_trade_asset_guard.sql` on a production-like Supabase project and confirm schema/function privileges.
- [ ] Verify that non-livestock asset categories are rejected by the database trigger, not merely hidden in the customer interface.
- [ ] Apply the migration to the intended Supabase environment and deploy the updated Boatswain API Edge Function.
- [ ] Configure and test the staff administrator workflow and operational inspection evidence.
- [ ] Seed opening stock only from an approved physical count; do not assume 4 cattle, 20 chickens, 3 horses or 100 fish are available.
- [ ] Record verified source references for executable prices; keep all other quotes indicative.
- [ ] Run a controlled staging buy, rejected resale and accepted resale, reconciling inventory and wallet ledger before any customer launch.

No provider integration is required for a purchase paid from an already verified NGN wallet balance. Incoming wallet funding still requires the separately documented approved virtual-account provider and verified webhook settlement. This feature does not implement withdrawals.

**Current delivery boundary:** customer trading code and its initial regression suite have been merged to `main` (PR #48). Additional asset-eligibility and customer care-schedule improvements are in PR #50. The live website must not be represented as offering real livestock trading until all required migrations are applied to the intended Supabase project, the updated Edge Function is deployed, opening stock is physically verified, and controlled staging settlement tests pass.
