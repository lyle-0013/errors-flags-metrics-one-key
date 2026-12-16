# Property Pipeline Failure Alerts: Attribute API Error Metrics and Log Search

Searching every nightly pipeline event gives detailed failure evidence, but a one-person property management SaaS also needs to know which workload caused the search. Resolve that trade-off by making run identity part of the alert design: use bounded counters for routine detection and structured log searches for investigation, with an explicit owner for every search.

| Approach | Attribution rule | Main trade-off |
| --- | --- | --- |
| Search logs for each alert evaluation | Record the evaluation window, run filter, and query owner | Direct access to failure evidence; repeated searches become another workload to account for |
| Poll counters, then search the affected run | Attribute detection separately from investigation | Less detail in the alert; requires a dependable link to retained events |
| Poll a run-status record | Attribute each check to the scheduled run | Clear completion accounting; does not explain individual API failures |

Short answer: for this design, choose counters for API failure detection, a completion record for the nightly pipeline, and scoped log search for diagnosis. Choose log-based detection instead when the failure predicate still changes frequently and the existing events contain the fields needed to evaluate it. These are implementation choices, not claims about a particular service's bill.

## What should a failed nightly run actually charge back to?

Start with the work.

Consider an illustrative pipeline that imports property records, normalizes lease data, and writes a reconciliation result. Its API may accept a job successfully while the later import fails. A successful HTTP response therefore should not stand in for successful completion in this design. Define those outcomes separately: request accepted, stage failed, and run completed are different events. Otherwise an API error alert can look quiet while the job the property manager needs remains unfinished.

The attribution unit should be a scheduled run with a bounded set of stages. Give its diagnostic events a run identifier and a workload owner. A retry should retain the run identity while recording its own attempt. That lets an investigator distinguish one scheduled job with repeated attempts from several independent jobs, without pretending that an error event is a distinct failed run.

For example, use three stage names: import, normalize, and reconcile. Those names and the sample identifiers below are proposed application conventions. They are not fields that a logging standard supplies automatically. Define their meaning alongside the pipeline code, including which component emits the final completion record and what happens when it never arrives.

Cost attribution needs another distinction.

Event counts can allocate a shared logging expense by an agreed rule, but they do not prove what an individual query cost. Keep measured usage, internal allocation, and estimates separate. If the backend exposes only aggregate usage, report the allocation method and the unallocated remainder. Don't label a proportional estimate as a measured property-level expense. Consider a proposed acceptance test with 1 scheduled run and 2 attempts: the first attempt fails reconciliation, the second completes, and both emit diagnostic events. The accounting should retain both attempts under that run. An investigator might search once across both attempts, while the detector evaluates the same time window repeatedly. Those are distinct activities. Record each search or evaluation against its owner if the execution layer supplies that evidence; do not divide the aggregate logging bill by the number of failure events and call the result a query measurement. This example describes a test fixture, not production usage or a benchmark.

This is the first decision criterion: can the system explain which run, stage, and activity generated the usage? A low total with no owner is hard to improve. For a solo operator, the useful revenue-per-hour question is which recurring investigation can be shortened without obscuring a customer-impacting failure.

## Keep alert identity smaller than investigation identity

The second criterion is how much identity belongs in the detection path. Keep the exact run identifier in structured events and completion records. Use a small, controlled set of dimensions for counters, such as pipeline, stage, and outcome. Prometheus instrumentation guidance explains why label cardinality needs attention; a label for every run creates a different series for every distinct label combination.

Keep identifiers searchable.

An alert can name the failing stage and evaluation window, then provide enough context to locate affected runs. The investigator can narrow a search to that window, select a run, and inspect attempts. Avoid adding lease identifiers or arbitrary exception messages to counter labels just to make the first alert more descriptive. That trades a convenient notification for a growing set of metric identities.

For the property pipeline, write the detection contract before choosing a query interface: API failure detection concerns completed requests; stage failure detection concerns stage outcomes; completion detection concerns the scheduled job's deadline. A deadline miss should remain detectable even if the worker emits no final event. The deadline itself is a business choice, so this note does not invent a universal number of minutes.

Log-based detection can implement the stage predicate too. Specify how it treats repeated events, late arrivals, and an empty result. An empty search means no matching events were returned under that query's conditions. It should not silently become proof that the pipeline completed. Retain a separate completion check so that missing evidence has an explicit operational meaning.

## Carry attribution through one typed event boundary

Here is a proposed TypeScript boundary for failure events. It deliberately separates bounded stage names from the run and attempt identifiers used during investigation. The emitting application supplies the identifiers and timestamp; nothing here generates a metric series or calculates a bill.

```ts
type Stage = "import" | "normalize" | "reconcile";

type FailureEvent = {
  event: "pipeline.stage.failed";
  occurredAt: string;
  pipeline: "nightly-property-sync";
  workloadOwner: "property-operations";
  runId: string;
  attemptId: string;
  stage: Stage;
  errorCode: string;
};

function makeFailure(
  input: Pick<
    FailureEvent,
    "runId" | "attemptId" | "stage" | "errorCode"
  >,
  occurredAt: Date,
): FailureEvent {
  return {
    event: "pipeline.stage.failed",
    occurredAt: occurredAt.toISOString(),
    pipeline: "nightly-property-sync",
    workloadOwner: "property-operations",
    ...input,
  };
}

const example = makeFailure(
  {
    runId: "run-example-042",
    attemptId: "attempt-02",
    stage: "reconcile",
    errorCode: "RECONCILIATION_REJECTED",
  },
  new Date("2026-11-19T02:00:00.000Z"),
);

const serializedEvent = JSON.stringify(example);
```

Treat the serialized event as input to the application's existing logging boundary. The example stops there because transport, delivery guarantees, and storage behavior depend on that boundary. TypeScript types also do not validate an incoming queue message at runtime; validate externally supplied identifiers before constructing the event.

The OpenTelemetry logs data model provides a useful distinction between event and observation timestamps, as well as a place for attributes. If the logging layer supports that model, map the application timestamp and attributes deliberately. Preserve the difference between when the worker reported the failure and when the collector observed it. A delayed event can otherwise land outside the time range an investigator expects.

Test the contract with a repeated attempt, a delayed event, an API acceptance followed by a stage failure, and a run that never emits completion. Verify that retries stay attributable to one run and that the counter path does not acquire the run identifier as a label. For log-based detection, also verify that overlapping evaluations do not generate a fresh notification for the same unresolved condition. Those checks exercise the failure semantics, rather than merely checking that JSON can be serialized.

Ship weekly. A logging schema change belongs in that cadence: introduce the new field, verify that producers populate it, and then move the consuming query. Feature toggles can help separate deployment from activation, as Fowler describes. If a toggle controls the new alert predicate, give it a removal condition so the old and new paths do not become permanent parallel maintenance work.

## Should API failure alerts search error logs or poll metrics?

Prefer log-based detection while the definition of failure is still being discovered. Suppose reconciliation failures need to be separated by a structured error code that the events already carry, but the counter contract does not yet include a useful bounded classification. A scoped query can test the proposed distinction before the application adopts it as a stable detection signal. The benefit is flexibility; the obligation is to account for query execution and verify evaluation behavior.

Put boundaries around that choice.

Record the detector's owner, time window, filters, and query revision. Use a deliberately narrow scope for the property pipeline. Before attributing search usage to a particular run, check that the backend's usage evidence supports that precision; otherwise attribute it to the detector or investigation session and disclose the allocation rule.

A run-status poll is the better runner-up when the main question is simply whether the nightly job finished. It needs a deadline policy and an authoritative completion record, and it still needs logs when someone asks why a stage failed. Request error counters alone cannot supply that application-level completion contract.

Outsource the undifferentiated work where it fits the operating model, and keep the event meanings under application ownership. The decision should turn on the hours required to maintain detection, preserve useful evidence, and reconcile usage. Price is an input to that decision; an attractive unit rate does not establish that a detector answers the right question.

For this property pipeline, the durable boundary is straightforward: counters detect request and stage outcomes, completion records establish whether the scheduled work finished, and log searches explain particular runs. Attribute each activity at the level the evidence supports. That leaves a solo founder with a system that can explain both a failed job and the operational work spent investigating it.

## Sources

References for the timestamp model, cardinality trade-off, and deployment technique discussed above:

- https://opentelemetry.io/docs/specs/otel/logs/data-model/
- https://prometheus.io/docs/practices/instrumentation/
- https://martinfowler.com/articles/feature-toggles.html
