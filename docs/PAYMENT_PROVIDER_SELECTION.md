# Nigerian virtual-account provider selection

**Research checked:** 21 December 2026.  
**Decision status:** not selected. No provider credentials or merchant approval are present in this repository.

Boatswain's customer-funding model needs a persistent customer-linked NGN account, authenticated inbound-transfer notifications, transaction lookup/reconciliation and reliable duplicate-event handling. Select the provider based on the company's existing approved merchant account and written product/compliance eligibility—not on API convenience alone.

## Official documentation comparison

| Provider | Relevant capability | Important conditions / integration notes |
| --- | --- | --- |
| Paystack | Dedicated Virtual Accounts (DVA), reusable customer-linked NGN bank accounts. | Available to registered Nigerian businesses that have completed go-live. Customer details and consent are required; certain business categories including general services require identity validation. Webhook events include `charge.success` and account-assignment success/failure events. Default account creation limit is 1,000, subject to review. Paystack's support page currently states 1% per transaction capped at ₦300. |
| Flutterwave | NGN virtual accounts with dynamic and static account options. | Available to Nigerian merchants by default. Dynamic accounts are amount-bound and expire; static accounts require customer NIN or BVN and can be permanent. The webhook guide requires checking the configured `verif-hash` signature header and discourages relying on static IP allowlists because provider IPs may change. |
| Monnify | Customer Reserved Accounts designed for repeat customer payments and wallet top-ups. | Customer BVN or NIN is required when creating a reserved account. Sandbox does not process real transfers; use the Monnify payment simulator for test payments. Production webhook verification requires the `monnify-signature` HMAC-SHA512 check; the documentation also describes IP allowlisting. |

## Official sources

- Paystack Dedicated Virtual Accounts: https://paystack.com/docs/payments/dedicated-virtual-accounts/
- Paystack DVA pricing and requirements: https://support.paystack.com/en/articles/2124866
- Paystack webhook documentation: https://paystack.com/docs/payments/webhooks/
- Flutterwave NGN Virtual Accounts: https://developer.flutterwave.com/docs/virtual-accounts/ngn
- Flutterwave webhook verification: https://developer.flutterwave.com/docs/webhooks
- Monnify Customer Reserved Accounts: https://developers.monnify.com/docs/collections/recurring-payments/reserved-accounts
- Monnify webhook security: https://developers.monnify.com/docs/webhooks

## Selection checklist

Before implementation, Boatswain should confirm:

1. Which provider already has an approved company merchant account and live NGN collections enabled?
2. Whether the provider approves Boatswain's actual business categories and intended customer wallet/property-deposit use.
3. Which customer KYC fields and explicit consent are required before assigning a persistent virtual account.
4. Whether the provider supports stable customer accounts, transaction lookup, transfer notifications, refunds/reversals and settlement reports.
5. Commercial fees, settlement timing, account limits, support SLA and dispute handling in writing.
6. Whether test-mode account issuance and webhook delivery can be exercised end-to-end before live activation.

## Engineering decision

The current Boatswain schema and finance dashboard are provider-neutral. The selected adapter must implement account issuance, provider-account mapping, signed webhook verification, event persistence, transaction re-query and reconciliation. Only after a verified final-success event should the server create a `WalletFunding` record and call `settle_verified_wallet_funding`.

Do not use Flutterwave dynamic accounts as a substitute for a permanent wallet account without explicitly approving its amount/expiry behaviour. Do not generate a Paystack or Monnify account until the merchant and customer eligibility requirements have been met. Do not collect BVN/NIN or other identity data until the approved KYC purpose, consent, secure storage, access and retention policy are in place.

**No provider has been selected by this document.** The company must confirm its existing provider relationship before credentials or customer account issuance are implemented.
