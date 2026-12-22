# Boatswain NGN virtual-account provider decision

**Decision status:** Not selected. No provider credentials or merchant configuration have been installed.

The current wallet tables and settlement function are provider-neutral. The first live integration must be selected only after confirming that the Boatswain legal entity and settlement account are approved by the provider.

## Official capability comparison

| Provider | Relevant official capability | Important eligibility / compliance point |
| --- | --- | --- |
| Paystack | Dedicated Virtual Accounts (DVAs) provide reusable customer-linked NGN accounts. Paystack records incoming transfers as merchant transactions and sends webhooks, including `charge.success`; account assignment can also be asynchronous. | DVA availability requires a registered business that has completed go-live. Some business categories require customer identity validation before account assignment. Paystack's support page currently lists 1% transaction pricing capped at ₦300; confirm the current merchant-specific fee before launch. |
| Flutterwave | NGN virtual accounts support dynamic and static accounts. Static accounts can be reused; dynamic accounts have a transaction amount and expiry. Transfer webhooks are available. | Static NGN account creation requires the customer's BVN or NIN. Dynamic accounts are not a permanent wallet destination. |
| Monnify | Customer Reserved Accounts support reusable customer-linked bank-transfer destinations and transaction completion notifications. | Reserved-account creation requires BVN or NIN. Webhook notifications include a `monnify-signature` that must be verified using HMAC-SHA512 with the client secret. |

## Official documentation

- [Paystack Dedicated Virtual Accounts](https://paystack.com/docs/payments/dedicated-virtual-accounts/)
- [Paystack DVA eligibility and pricing](https://support.paystack.com/en/articles/2124866)
- [Flutterwave NGN Virtual Accounts](https://developer.flutterwave.com/docs/virtual-accounts/ngn)
- [Flutterwave Webhook verification](https://developer.flutterwave.com/docs/webhooks)
- [Monnify Customer Reserved Accounts](https://monnify-docs.playground.monnify.com/docs/collections/recurring-payments/reserved-accounts)
- [Monnify Webhook security](https://developers.monnify.com/docs/webhooks)

## Selection criteria for Boatswain

The chosen provider must support:

1. A reusable customer-specific NGN account, not only one-off payment accounts.
2. Registered Boatswain business onboarding and a verified settlement account.
3. A stable provider customer/account reference and transaction reference.
4. Signed server-to-server payment webhooks and transaction lookup/requery.
5. Duplicate, delayed, replayed and out-of-order event handling.
6. Reversal, chargeback and unmatched-payment reconciliation.
7. A documented fee schedule and settlement timing acceptable to the business.

## Current recommendation

A reusable Paystack DVA is a reasonable first candidate if the Boatswain legal entity has its own approved Paystack merchant account and has completed Paystack go-live. Its DVA flow and webhook lifecycle fit the existing wallet data model. If the business already has a verified Monnify reserved-account contract or Flutterwave static virtual-account capability, compare the actual merchant eligibility, BVN/NIN requirements, fees, settlement timing and support terms before choosing.

Do not reuse another project's merchant account or settlement account without confirming that it belongs to the correct legal entity and is approved for Boatswain's property and wallet-funding use case.

## Required owner confirmation

Before implementation, the business owner must confirm:

- Which registered Boatswain merchant account/provider will be used.
- The legal entity name and settlement bank account are approved for this activity.
- Whether customer BVN/NIN or bank-account verification is required and how customer consent, privacy, access and retention will be handled.
- Who owns reconciliation, refunds, reversals, customer complaints and daily finance sign-off.

Until a provider is selected and approved, the website must keep virtual-account details unavailable and must not accept instructions to transfer to an unofficial account.
