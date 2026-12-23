# Production availability monitoring runbook

## Automated monitor

The GitHub Actions workflow `.github/workflows/production-monitoring.yml` runs on pull requests touching the monitor/runbook and by manual dispatch. The recurring 15-minute schedule is intentionally paused until the configured Supabase hostname resolves reliably and the Academy/API catalogue checks pass. It checks:

1. The public GitHub Pages website returns HTTP 200 and serves the Boatswain HTML.
2. Supabase Edge API `/health` and `/ready` return HTTP 200 with `ok: true` and `database: connected`.
3. The public estate catalogue returns HTTP 200 and a JSON `estates` array.
4. The Academy course catalogue returns HTTP 200 and a JSON `courses` array.

A failed check produces a failed GitHub Actions run. Repository notification settings determine who receives the alert. This is an availability and response-contract monitor only; it does not prove customer authentication, payment settlement, plot allocation, farm trading, data correctness, backups or mobile-device behavior.

## Incident response

A pull-request monitor run on 23 December 2026 returned `curl: (6) Could not resolve host: vpjqwkmnwdlbbibkzdip.supabase.co` after retries. This is a DNS-resolution failure before HTTP or CORS handling. Verify the project reference and project availability in the authorised Supabase dashboard; do not guess a replacement URL. The monitor is allowed to report this as a non-blocking pull-request diagnostic, but scheduled production runs remain failing until the API host resolves and responds correctly.


1. Open the failed run and identify the failed endpoint and HTTP response.
2. Check the Supabase project status and Edge Function logs in the Supabase dashboard.
3. Check the GitHub Pages deployment history if the website check failed.
4. For an Academy-only failure, verify that the deployed `boatswain-api` Edge Function includes the Academy routes and that the database migrations for `AcademyCourse`, `AcademyLesson`, `AcademyEnrollment` and lesson progress are applied.
5. Do not retry financial operations or manually credit a wallet to recover from an outage.
6. Record the incident, affected time window, customer impact and recovery actions.
7. After service restoration, run the workflow manually and confirm all checks pass.
8. For data-integrity concerns, pause affected customer transactions and reconcile provider events, immutable ledger entries and database records before reopening.

## Remaining operational gates

- Configure an on-call owner and ensure repository Actions failure notifications reach that owner.
- Add a monitored error/latency platform and alert routing appropriate to the production support agreement.
- Configure Supabase backup retention and complete a documented restore rehearsal.
- Add provider-specific payment reconciliation only after Boatswain selects and contracts a provider.
- Keep production secrets in Supabase/GitHub protected secret stores; never put them in this workflow or repository.
- Treat real-device iOS Safari and Android tests as separate release evidence.

## Scope and limitations

After the DNS/API issue is resolved and the monitor has passed a manual run, re-enable the 15-minute schedule in the workflow. Until then, do not treat an absent scheduled alert as evidence of availability.

The monitor makes unauthenticated public GET requests only. It does not read or write customer data, does not expose secrets, and does not mutate production records. The configured Supabase project URL is the project referenced by the application source; confirm it before changing production infrastructure.
