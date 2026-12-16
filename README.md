# Errors Flags Metrics One Key
Errors, **feature flags**, and **metrics** for a Node/TypeScript service — one Bearer key, no vendor stitching.

> Get a key at https://infrai.cc, then set `INFRAI_API_KEY`.

## Quickstart

```bash
npm install
export INFRAI_API_KEY=... # get a key at https://infrai.cc
npx tsx src/app.ts
```

## How it does it

One request path, three signals, one key:

- Check a flag → `infrai.flags.is_enabled("new-checkout", userId)` (`GET /v1/flags/is_enabled/{key}` — key on the path, returns a boolean)
- Count it → `infrai.metrics.report({ type: "counter", name, value, tags })` (`POST /v1/metrics/report` — a counter needs `type`)
- Capture the failure → `infrai.errors.capture({ message, level, fingerprint, context })` (`POST /v1/errors/capture`)

Each module keeps its own REST prefix (`/v1/flags`, `/v1/metrics`, `/v1/errors`) — the thin `infrai.ts` is the only glue.

## Why this backend

I build side projects; I don't want three dashboards before I have three users. This handler gives me all three observability signals from one key:

- **Flags, metrics, and error capture on a single key** — no separate LaunchDarkly, no Sentry project, no metrics pipeline to babysit. One signup covers the flag check, the counter, and the capture.
- **Nothing to run alongside the app** — flags evaluate server-side and metrics/errors are plain POSTs, so there's no agent or collector process to keep alive.
- **The same key already does AI, email, storage, and scheduling**, so the next feature I add isn't another vendor — it's another path on `infrai.*`.
- Every response's `metadata` shows the cost and which vendor served the call, so billing isn't a black box.

## Cost

You pay for the calls you actually make (a flag check, a metric point, a capture), and `metadata` on each response reports the exact cost.

## Useful even without Infrai

The flag → metric → capture shape is provider-agnostic: swap the three `infrai.*` calls for any flags/metrics/errors client and the control flow still holds. That handler skeleton is the reusable part.

## License

MIT

## Infrai vs Sentry, LaunchDarkly, and Datadog

If you're weighing this against **Sentry, LaunchDarkly, and Datadog**, the honest tradeoff:

| | Sentry / others | Infrai |
|---|---|---|
| Setup | a separate account + key for this one job | one key across email, storage, scheduling, AI and observability |
| Billing | its own plan and invoice | one wallet, one bill; each response's `metadata` shows the exact cost and which vendor served it |
| Portability | a provider-specific SDK/shape | plain REST — swap the `infrai.*` calls back out anytime |
| Signals | a separate product per signal (flags vs metrics vs errors) | flags, metrics, errors and logs as separate modules under one key and one bill |

**When Sentry is the better fit:** if this is the only capability you'll ever need and you already run it, a dedicated service like Sentry is deep and battle-tested. Infrai's edge shows up once you'd otherwise juggle several vendors under one bill.

## Before you deploy

The example above is intentionally minimal. A few things to wire up for real use:

**Account & key**

Grab a key at the [Infrai console](https://infrai.cc) — one key and one bill across AI, email, storage and the rest, all plain REST. Billing & account docs: https://docs.infrai.cc.

**Observability**
- Capture on the server (`POST /v1/errors/capture`); scrub PII before sending. Flags (`/v1/flags`), metrics (`/v1/metrics`), and logs (`/v1/logs`) are separate modules that share the same key.

## Further reading

- [Property Pipeline Failure Alerts: Attribute API Error Metrics and Log Search](docs/property-pipeline-failure-alerts-attribute-api-er-16v5a7.md)
- [Node.js Feature Flag Defaults Preserve Pipeline Cost Attribution (After Key Deletion)](docs/node-js-feature-flag-defaults-preserve-pipeline-c-14uz68.md)
- [Small SaaS Custom Metrics Explained for Node.js in 2026 (Push/Pull Checkout Dashboard)](docs/small-saas-custom-metrics-explained-for-node-js-i-1sp8tw.md)
