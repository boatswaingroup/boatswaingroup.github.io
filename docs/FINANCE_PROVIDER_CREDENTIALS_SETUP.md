# Boatswain payment provider credentials — setup sheet

**Current state: no payment provider is connected.** This is intentional. Do not enter real credentials into GitHub, a customer-facing form, a support chat, or a database table.

## Where credentials will go

The secure destination for the payment integration is the **Supabase project → Edge Functions → Secrets** page:

https://supabase.com/dashboard/project/vpjqwkmnwdlbbibkzdip/functions/secrets

Only an Owner/Administrator should add or rotate secrets. Supabase makes these values available to server-side Edge Functions; they must never be embedded in `index.html`, a mobile APK, public GitHub files, or browser JavaScript.

For local development only, use `supabase/functions/.env` (which must remain untracked and ignored). Never commit that file. A tracked example file may contain variable names and blank placeholders only.

## Provider selector

Set exactly one of the following when a merchant account is approved:

```dotenv
BOATSWAIN_PAYMENT_PROVIDER=none
BOATSWAIN_PAYMENT_MODE=sandbox
```

Allowed provider values: `none`, `paystack`, `flutterwave`, `monnify`. Allowed modes: `sandbox`, `live`.

## Credential fields to prepare

Keep all values blank until the company has completed provider onboarding and received credentials.

### Paystack

```dotenv
PAYSTACK_SECRET_KEY=
PAYSTACK_WEBHOOK_SECRET=
PAYSTACK_BASE_URL=https://api.paystack.co
```

Paystack webhook signature verification uses the secret key. The separate webhook variable is reserved for a future adapter/config compatibility; do not assume it is a second Paystack-issued signing secret.

### Flutterwave

```dotenv
FLW_SECRET_KEY=
FLW_SECRET_HASH=
FLW_BASE_URL=https://api.flutterwave.com
```

The webhook hash must match the value configured in the Flutterwave dashboard. The adapter must verify it before accepting an event, then re-query the transaction through the provider API before wallet settlement.

### Monnify

```dotenv
MONNIFY_API_KEY=
MONNIFY_SECRET_KEY=
MONNIFY_CONTRACT_CODE=
MONNIFY_BASE_URL=
MONNIFY_WEBHOOK_IP_ALLOWLIST=
```

Use the production or sandbox base URL supplied by Monnify for the selected environment. Verify the provider's HMAC-SHA512 signature and re-query the transaction before settlement. IP allowlisting is an additional control, not a replacement for signature verification.

## Customer account issuance prerequisites

Before assigning any customer's persistent NGN virtual account:
1. Confirm provider approval for Boatswain's actual business activity and wallet/property funding model.
2. Confirm the provider's required customer identity checks and consent language.
3. Approve the privacy notice, KYC purpose, retention schedule and staff access policy for any BVN/NIN data.
4. Test account assignment, incoming transfer notification, duplicate webhook delivery, reversals, transaction re-query and reconciliation in sandbox.
5. Confirm fees, limits, settlement timing, support escalation and refund handling in writing.

Do not request BVN/NIN in the Boatswain app until the selected provider's exact requirements and a compliant secure collection flow have been approved.

## Activation checklist

- [ ] Company merchant account approved by the provider.
- [ ] Business category and intended wallet use approved in writing.
- [ ] Sandbox credentials stored in Supabase Edge Function Secrets.
- [ ] Provider webhook URL registered and secret/hash configured.
- [ ] Signature verification and provider-side transaction re-query tested.
- [ ] Duplicate and out-of-order events tested.
- [ ] Reversal/refund and reconciliation procedures tested.
- [ ] Finance and compliance sign-off recorded.
- [ ] Live credentials added to the production Supabase project by an authorized owner.
- [ ] Live mode enabled only after an end-to-end low-value controlled test.

## Non-negotiable settlement rule

A browser redirect, uploaded receipt, screenshot, staff note, or unverified webhook must never credit a wallet. The backend must authenticate the provider event, verify the transaction independently, match the expected account/customer/currency/amount, persist an idempotent funding record, and only then call the verified wallet settlement function.

**Do not paste secret values into this document.** It is a checklist and field-name template, not a credential store.
