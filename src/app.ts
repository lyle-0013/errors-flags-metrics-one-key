import { infrai } from "./infrai.ts";

const CHECKOUT_FLAG = "errors_flags_metrics_example_checkout";

// Day-one observability for one request path: a feature flag picks the code path,
// a counter metric tallies it, and any exception is captured — all behind one key.

/** Seed the flag once (e.g. at deploy time): create it enabled, default off. */
export async function setup(): Promise<void> {
  await infrai.flags.set({ key: CHECKOUT_FLAG, type: "boolean", default_value: false, enabled: true });
}

export async function handleCheckout(userId: string, amountCents: number): Promise<string> {
  // 1) Feature flag — evaluated server-side (GET /v1/flags/is_enabled/{key}), no client SDK.
  const useNew = await infrai.flags.is_enabled(CHECKOUT_FLAG, userId);
  const variant = useNew ? "new" : "legacy";

  // 2) Metric — a counter needs a "type"; tag it by variant.
  await infrai.metrics.report({ type: "counter", name: "checkout.started", value: 1, tags: { variant } });

  try {
    if (amountCents <= 0) throw new Error("amount must be positive");
    return `checkout ok via ${variant}`;
  } catch (err) {
    // 3) Error capture — grouped by a stable fingerprint, with context to debug.
    await infrai.errors.capture({
      message: (err as Error).message,
      level: "error",
      fingerprint: ["checkout", variant],
      context: { userId, amountCents, variant },
    });
    throw err;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  setup()
    .then(() => handleCheckout("u_1", 0))
    .catch((e) => console.error("checkout failed:", e.message));
}
