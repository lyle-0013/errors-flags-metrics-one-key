# Small SaaS Custom Metrics Explained for Node.js in 2026 (Push/Pull Checkout Dashboard)

For a small SaaS custom metrics dashboard covering property management checkout, start with application counters and periodic pull collection if the service is reachable. A push API is an alternative when that collection model does not fit the service lifecycle. The outcome you need is evidence that a release is safe to keep running.

| Choice | Collection boundary | Rollback question to test |
| --- | --- | --- |
| Pull collection | A collector requests application measurements | Can collection continue across replacement instances? |
| Push API | The application sends measurements to a receiver | Can accepted measurements survive application replacement? |
| Either approach | Storage and queries sit beyond collection | Can previous and candidate releases still be compared? |

TL;DR: Prefer periodic pull for a reachable, long-running checkout service when that is the least complex collection path. Choose push when service reachability or process lifetime makes collection awkward, provided delivery and shutdown behavior are defined. Neither direction alone establishes rollback safety. Preserve release attribution, distinguish missing data from zero failures, and test the dashboard during replacement.

## How should a small SaaS custom metrics dashboard support checkout rollback?

The decision axis is evidence continuity.

Suppose a property management application deploys a change to its checkout workflow. The operator needs to decide whether to keep that release or restore the previous one. A combined failure count cannot answer which release produced the failures; a blank panel cannot establish that checkout recovered.

Define the measurement boundary before choosing transport. For this note, a checkout attempt ends when the application records either completion or failure. That is an illustrative definition, not a claim about any payment system. If a workflow has an unresolved external outcome, keep it outside that completed-attempt denominator until the application reconciles it. Otherwise a delayed result can masquerade as a successful checkout.

Keep the receipt.

Metrics summarize attempts; the application's durable transaction record remains the place to resolve one specific checkout. OpenTelemetry's metrics concepts describe measurements and aggregation, which is the useful distinction here: a dashboard count supports a rollout decision, while individual transaction evidence supports reconciliation.

The first criterion is whether both release cohorts remain interpretable after replacement. Attach a deployment identifier through a controlled resource attribute or a bounded metric attribute. Decide how many releases the dashboard will compare. Avoid putting a checkout identifier, property address, tenant name, or arbitrary exception message into metric dimensions. Those belong in appropriately protected diagnostic records when needed.

There is a trade-off. Release attribution introduces more series to manage, but removing it makes the rollback comparison ambiguous. Keep the dimension narrow: the candidate, the previous release, and a deliberate retention policy. Do not encode every property or customer into the same metric just because the dashboard can group by attributes. For an illustrative rehearsal, compare 2 release cohorts over the same observation window. If the candidate receives fewer attempts, display its denominator beside the failure rate rather than implying equal evidence. A candidate with 1 failed attempt out of 2 completed outcomes needs a different operational judgment from one with 100 failed attempts out of 200 completed outcomes, despite the identical fraction. These are example counts, not production measurements or universal release thresholds. The dashboard should expose that distinction before the operator decides to roll back.

## Collection health is the second criterion

Pull and push describe collection direction.

They do not specify retention, retries, deduplication, or the query that turns measurements into a panel. Treat those as separate design decisions. The OpenTelemetry metrics documentation gives collection and aggregation vocabulary; use that vocabulary to ask what each boundary actually promises. For a beginner, the important separation is between collecting a measurement, storing it, and querying it: a dashboard cannot recover observations that never reached storage.

For pull, the deployment question is whether the collector can reach every relevant instance and observe its measurements before that instance disappears. An in-memory counter has an obvious boundary: replacing the process replaces its local state. A collection interval therefore needs to be evaluated against the service's actual lifecycle. Don't assume the final measurements were collected just because earlier requests worked.

For push, ask what receiver acceptance means and where pending measurements live. A sender that keeps its queue only in memory still has a process-lifetime boundary. Retrying after an uncertain acknowledgment also requires an explicit duplicate policy. The correct policy depends on whether the receiver accepts cumulative snapshots, individual increments, or another representation; adding every retried snapshot as a new increment would change the count.

Missing isn't zero.

Give collection health its own panel or visible status. When the candidate release stops reporting, its failure-rate panel should become unknown according to the dashboard's missing-data policy. It should not quietly display a reassuring zero. Define the observation window, the minimum completed-attempt volume needed for a decision, and the collection freshness requirement before rollout. These are operating thresholds to choose for the application, not universal numbers.

For a solo SaaS operator, the revenue-per-hour question is how much recurring attention these semantics demand. A transport that needs custom retry handling, queue inspection, and shutdown debugging has an ongoing time cost. Outsource the undifferentiated collection and storage work where that reduces maintenance, while retaining control over what a checkout attempt means and what evidence permits a rollback decision.

## A minimal measurement boundary

Keep the application example smaller than the transport.

This TypeScript sketch records two terminal outcomes and exposes a cumulative snapshot. The deployment identifier is supplied by trusted release configuration. The example identifiers and counts are illustrative.

```ts
type Outcome = "completed" | "failed";

interface CheckoutMeasurement {
  name: "property_checkout_attempts";
  unit: "{attempt}";
  release: string;
  outcome: Outcome;
  cumulativeCount: number;
  processStartedAt: number;
  observedAt: number;
}

function createCheckoutMetrics(release: string) {
  const processStartedAt = Date.now();
  const counts: Record<Outcome, number> = { completed: 0, failed: 0 };

  return {
    record(outcome: Outcome): void {
      counts[outcome] += 1;
    },
    snapshot(): CheckoutMeasurement[] {
      const observedAt = Date.now();
      const outcomes: Outcome[] = ["completed", "failed"];
      return outcomes.map((outcome) => ({
        name: "property_checkout_attempts",
        unit: "{attempt}",
        release,
        outcome,
        cumulativeCount: counts[outcome],
        processStartedAt,
        observedAt,
      }));
    },
  };
}

const metrics = createCheckoutMetrics("checkout-candidate");
metrics.record("completed");
metrics.record("failed");
const measurements = metrics.snapshot();
```

This is an application-side contract, not a standard wire format or a complete exporter. A pull handler can obtain a snapshot when requested; a push adapter can obtain one on its export schedule. Either adapter must map the fields into its chosen metric representation and preserve distinct process identity when multiple instances report. The start timestamp provides lifecycle context; it is not a unique instance identifier.

The two calls produce 1 completed attempt and 1 failed attempt for this process. For a dashboard window, derive changes in the cumulative counters with reset-aware handling, then aggregate those changes across instances of each release. Divide failed attempts by completed plus failed attempts only when that denominator is positive. Averaging per-instance percentages would give a quiet instance the same weight as a busy one.

Place the real recording call at the workflow's defined terminal boundary. Recording in a generic request error handler can count an unrelated request failure as a checkout failure; recording before durable application state is settled can misclassify an unresolved attempt. Decide separately whether a retried checkout counts as another attempt. The name here says attempts deliberately.

## Prove the decision during a weekly release

Ship weekly, with a repeatable rollback rehearsal attached to the release process. Use synthetic checkout attempts with known outcomes. Record the candidate release, replace one instance, and verify that the dashboard retains the earlier observations while treating the new process correctly. Then restore the previous release and confirm that the two cohorts remain distinguishable.

Test the uncomfortable collection cases too: an unreachable application for pull, an unavailable receiver for push, and a process exit with measurements pending. Inspect which observations arrived, which remain uncertain, and how the panel represents that uncertainty. If a test loses its final attempt, document that measurement boundary and decide whether it is acceptable for the rollout decision. A green panel without fresh observations should fail this rehearsal.

Keep transaction checks alongside it. A metrics rehearsal can establish that the dashboard reflects the synthetic outcomes; it cannot prove that every external operation was reversed or every business record reconciled. Rollback safety needs both operational signals and the workflow's own correctness checks.

## When the runner-up earns its complexity

Push becomes the stronger candidate when the collector cannot reach the application or when a process may finish between collection opportunities. That is a reason to evaluate push, with an explicit delivery contract and lifecycle test. It is not evidence that every final measurement will arrive.

Conversely, pull deserves another look when the push path introduces a queue whose retries and shutdown behavior the operator must maintain. Choose the approach that keeps checkout evidence interpretable through replacement with the least recurring work. The dashboard's job is to support a defensible keep-or-rollback decision before the next weekly release.

## References

The metrics source below supplies the measurement and aggregation concepts used here. The appender reference concerns a separate logging pipeline; it is useful background for keeping diagnostic records distinct from aggregate metrics, rather than evidence about a metrics transport's delivery guarantees.

## Further reading

- OpenTelemetry, Metrics signal concepts: https://opentelemetry.io/docs/concepts/signals/metrics/
- Logback manual, Appenders: https://logback.qos.ch/manual/appenders.html
