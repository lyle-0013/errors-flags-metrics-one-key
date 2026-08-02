// infrai.ts — tiny Infrai REST helper. No SDK to install; one Bearer key for everything.
const BASE = "https://api.infrai.cc";
// Get a key at https://infrai.cc, then set INFRAI_API_KEY.
const KEY = process.env.INFRAI_API_KEY!;

// One call() for every module: pick the method, interpolate {path} params, read the envelope.
async function call<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, headers: { Authorization: `Bearer ${KEY}` } };
  if (body !== undefined) {
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const r = await fetch(`${BASE}${path}`, init);
  const env = await r.json();                    // envelope: { ok, data, error, metadata }
  if (!env.ok) throw new Error(`${env.error?.code}: ${env.error?.hint}`);
  // env.metadata carries cost / vendor / latency — log it if you like.
  return env.data as T;
}

// Namespaced so call sites read infrai.errors.capture(...) / infrai.metrics.report(...).
// Three DISTINCT prefixes — flags/metrics/errors are separate modules, not /v1/errors/*.
const enc = encodeURIComponent;
export const infrai = {
  errors: {
    capture: (p: Record<string, unknown>) => call("POST", "/v1/errors/capture", p),
  },
  flags: {
    set: (p: Record<string, unknown>) => call("POST", "/v1/flags/set", p),
    // GET with the key on the PATH; unwrap the evaluation result to a boolean.
    is_enabled: async (key: string, userId?: string) => {
      const result = await call<{ value: boolean }>(
        "GET",
        `/v1/flags/is_enabled/${enc(key)}` + (userId ? `?user_id=${enc(userId)}` : ""),
      );
      return result.value;
    },
  },
  metrics: {
    report: (p: Record<string, unknown>) => call("POST", "/v1/metrics/report", p),
  },
};
