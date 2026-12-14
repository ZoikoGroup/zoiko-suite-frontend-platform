// Server-only HTTP client for the ZoikoSuite backend.
//
// SERVER-ONLY BY DESIGN. The Go services ship no CORS middleware, so a browser
// fetch straight to :8083 would be blocked by the preflight. Fetching from
// Server Components sidesteps CORS entirely and keeps backend hostnames off the
// client. Never import this from a "use client" component.
//
// Note on caching: in Next.js 16 fetch is uncached by default, so dashboard
// panels always read live state without an explicit no-store.

import { REQUEST_TIMEOUT_MS, WRITE_TIMEOUT_MS, serviceLabel, serviceUrl, type ServiceName, type ApiService } from "./config";
import { envelopeHeaders, type EnvelopeOptions, type Identity } from "./envelope";

export type { ServiceName, ApiService };

/**
 * Result of a backend call. Deliberately a union rather than a throw: one
 * unavailable service should degrade its own panel to an empty state, not take
 * down the whole dashboard render.
 */
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };

export type ApiError = {
  kind: "unreachable" | "timeout" | "http" | "malformed";
  status?: number;
  message: string;
  /**
   * The parsed error body, when the service sent one.
   *
   * `message` folds an error body into a single human string, which is right
   * for the great majority of refusals and destructive for the few that carry
   * STRUCTURED findings. schema-registry-svc answers a breaking change with
   * `{error, violations: [...]}` — the violations name the exact field that
   * broke, and folding kept only the word "incompatible schema change". The
   * console then could not tell that 409 apart from the other 409 the same
   * endpoint returns (a lost version race) and reported a breaking change as a
   * race, telling the reader to retry when what they had to do was change the
   * schema. Retrying produced the same message forever.
   *
   * Scraping the array back out of the folded string is the wrong fix — the
   * same conclusion financial-close-svc's structured 422 reached. The body is
   * kept intact here instead, and callers that need a field read it directly.
   */
  body?: unknown;

  /**
   * Set when the refusal came from the gateway's GOV-01 tenant-context
   * resolution rather than from the service the request was addressed to.
   *
   * gateway-auth-svc resolves the tenant against tenant-entity-registry-svc
   * before Traefik forwards anything, so these refusals never reach the backend
   * at all — and they carry the same 403/503 statuses a backend uses for
   * completely different reasons. Without this flag the console would report a
   * suspended tenant as "authorization-svc refused your principal", which sends
   * the reader to an RBAC grant that was never the problem.
   *
   * `denied` — the registry answered: unknown tenant, suspended tenant, or a
   * legal entity belonging to a different tenant. Re-authenticating will not
   * help.
   * `unresolved` — the registry could not be reached, so no decision exists and
   * nothing was written. Retry.
   */
  tenantContext?: "denied" | "unresolved";
};

/**
 * Read the gateway's GOV-01 signal off a response.
 *
 * Traefik returns an unsuccessful ForwardAuth reply to the client verbatim —
 * status, body and headers — which is what makes this readable here. Unknown
 * values are dropped rather than passed through, so a future header value
 * cannot silently become a state the console does not handle.
 */
function tenantContextSignal(response: Response): "denied" | "unresolved" | undefined {
  const signal = response.headers.get("X-Tenant-Context");
  return signal === "denied" || signal === "unresolved" ? signal : undefined;
}

// Identity moved to ./envelope, where it sits alongside the rest of the §4
// canonical input contract it is one part of. Re-exported so the ~30 lib/api
// modules that import it from here keep working.
export type { Identity, EnvelopeOptions, EnvelopeViolation } from "./envelope";

type GetOptions = EnvelopeOptions & {
  /** Query parameters. Undefined and empty values are dropped. */
  query?: Record<string, string | number | undefined>;
  identity?: Identity;
  /**
   * Called with the response headers of a successful read. API-3 services
   * answer a record's version as its ETag; a console that sends If-Match on
   * the next command reads it here (see lib/api/jurisdictions/core.ts).
   */
  onHeaders?: (headers: Headers) => void;
  /**
   * This read's own time limit, for the few reads that are slow by nature
   * (aggregates over the decision log). Defaults to ZOIKO_API_TIMEOUT_MS.
   */
  timeoutMs?: number;
};

type WriteOptions = EnvelopeOptions & { 
  identity?: Identity;
  extraHeaders?: Record<string, string>;
};

/**
 * GET a JSON resource from a backend service.
 *
 * Every ZoikoSuite service accepts an optional X-Correlation-ID and echoes it
 * into its logs and emitted events, so we always send one — that's what makes a
 * dashboard read traceable through the audit pipeline.
 */
export async function apiGet<T>(
  service: ServiceName,
  path: string,
  options: GetOptions = {},
): Promise<ApiResult<T>> {
  const url = new URL(serviceUrl(service) + path);

  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }

  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        // materialWrite: false — a read carries no idempotency key. See envelope.ts.
        ...envelopeHeaders({ ...options, materialWrite: false }),
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    // AbortSignal.timeout rejects with a TimeoutError DOMException; anything
    // else at this layer means we never reached the service at all.
    const isTimeout = cause instanceof DOMException && cause.name === "TimeoutError";
    return {
      ok: false,
      error: {
        kind: isTimeout ? "timeout" : "unreachable",
        message: isTimeout
          ? `${serviceLabel(service)} did not respond within ${options.timeoutMs ?? REQUEST_TIMEOUT_MS}ms`
          : `${serviceLabel(service)} is unreachable at ${serviceUrl(service)}`,
      },
    };
  }

  if (!response.ok) {
    // Parse the body on reads too, not only on writes. A 4xx from a GET is
    // usually a bad query parameter and the service says which one — answering
    // `invalid_from` or `missing_field: tenant_id`. Discarding that left the UI
    // with a bare status code and no way to explain a fixable mistake.
    const { detail, body: errorBody } = await readErrorDetail(response);
    return {
      ok: false,
      error: {
        kind: "http",
        status: response.status,
        message: detail
          ? `${serviceLabel(service)} rejected the request (${response.status}) — ${detail}`
          : `${serviceLabel(service)} returned ${response.status} for ${path}`,
        body: errorBody,
        tenantContext: tenantContextSignal(response),
      },
    };
  }

  options.onHeaders?.(response.headers);
  try {
    return { ok: true, data: (await response.json()) as T };
  } catch {
    return {
      ok: false,
      error: { kind: "malformed", message: `${serviceLabel(service)} returned a non-JSON body for ${path}` },
    };
  }
}

/**
 * Pull the human-readable part out of an error body.
 *
 * Services are not uniform about which key carries it:
 * configuration-feature-flag-svc uses `message`, purchase-order-svc uses
 * `detail`, validation failures everywhere use `field`, and machine codes come
 * back under `error`. Collect all of them rather than picking one and silently
 * losing the others.
 *
 * delegated-authority-svc answers business refusals with `error_code` /
 * `error_message` — the legacy handler dialect, distinct from the envelope
 * middleware's `error`/`detail`. Without folding those, its refusals reach an
 * @/lib/api/delegations explainDelegationError empty, and every refusal this
 * register produces (self_dealing, delegator_mismatch,
 * delegator_lacks_authority, terminal revoke) renders the bare status line
 * instead of the sentence written for it.
 */
async function readErrorDetail(response: Response): Promise<{ detail: string; body?: unknown }> {
  return response
    .json()
    .then((body: { error?: string; code?: string; field?: string; message?: string; detail?: string; error_code?: string; error_message?: string }) => ({
      // API-2 problem details carry the machine code in `code`, not `error`;
      // without it every caller matching a code (.includes("access_denied"))
      // saw only the human detail and fell through to a generic message.
      detail: [body.error ?? body.code, body.field, body.message, body.detail, body.error_code, body.error_message]
        .filter(Boolean)
        .join(": "),
      // Returned alongside the folded string, not instead of it: a caller that
      // needs a structured member (schema-registry-svc's `violations`) reads it
      // here rather than trying to recover it from prose. See ApiError.body.
      body: body as unknown,
    }))
    .catch(() => ({ detail: "" }));
}

/** Successful write, carrying the backend's status so callers can tell 201 from 200. */
export type ApiWriteResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; error: ApiError };

/**
 * POST a JSON body to a backend service.
 *
 * Unlike apiGet this surfaces the HTTP status on success, because several
 * ZoikoSuite services distinguish 201 (a real state transition was recorded)
 * from 200 (the submitted state matched what was already stored, so nothing was
 * written). Collapsing those would hide a governance-relevant fact.
 *
 * A 4xx body is parsed and its `error` / `field` keys are folded into the
 * message so validation failures reach the UI intact instead of as "400".
 */
export async function apiPost<T>(
  service: ServiceName,
  path: string,
  body: unknown,
  options: WriteOptions = {},
): Promise<ApiWriteResult<T>> {
  return apiWrite<T>("POST", service, path, body, options);
}

/**
 * PUT a JSON body to a backend service.
 *
 * Same semantics as apiPost. Separate because the two services are not uniform
 * about method choice for a restatement: purchase-order-svc amends with
 * POST /{id}/amend, while contract-lifecycle-svc revises with PUT /{id}.
 */
export async function apiPut<T>(
  service: ServiceName,
  path: string,
  body: unknown,
  options: WriteOptions = {},
): Promise<ApiWriteResult<T>> {
  return apiWrite<T>("PUT", service, path, body, options);
}

/**
 * PATCH a JSON body to a backend service.
 *
 * Distinct from apiPut because the semantics the services attach to it differ:
 * a PUT here restates a whole resource, while access-control-svc's
 * PATCH /v1/role-definitions/{id} is a partial update where an omitted field
 * means "leave it alone" — sending an empty role_name would not blank the name,
 * it would keep the current one. A caller must be able to express "change only
 * the status" without also having to resend every other field correctly.
 */
export async function apiPatch<T>(
  service: ServiceName,
  path: string,
  body: unknown,
  options: WriteOptions = {},
): Promise<ApiWriteResult<T>> {
  return apiWrite<T>("PATCH", service, path, body, options);
}

/**
 * DELETE a resource.
 *
 * tenant-entity-registry-svc uses DELETE for its two end-dating operations
 * (entity hierarchies and jurisdiction assignments). Despite the verb nothing
 * is removed — both set effective_to, per the no-hard-delete doctrine — and
 * both take the end date as a required `end_date` query parameter rather than
 * a body, which is why this takes `query` and no payload.
 *
 * identity-context-svc's revoke-support-context DELETE accepts an optional JSON
 * body carrying the revocation reason (best-effort; the first reason stands).
 * `data` is sent when present, omitted otherwise.
 */
export async function apiDelete<T>(
  service: ServiceName,
  path: string,
  options: WriteOptions & { query?: Record<string, string | number | undefined>; data?: unknown } = {},
): Promise<ApiWriteResult<T>> {
  const url = new URL(serviceUrl(service) + path);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return apiWrite<T>("DELETE", service, url.toString(), options.data, options, true);
}

async function apiWrite<T>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  service: ServiceName,
  path: string,
  body: unknown,
  options: WriteOptions = {},
  absoluteURL = false,
): Promise<ApiWriteResult<T>> {
  const url = absoluteURL ? path : serviceUrl(service) + path;

  const { extraHeaders, ...envelopeOptions } = options;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        // materialWrite: true — every method reaching here changes state, so the
        // envelope carries an idempotency key (INV-08). DELETE included: it is
        // idempotent at the HTTP level but not at the accounting level, and the
        // registry's end-dating routes use it.
        ...envelopeHeaders({ ...envelopeOptions, materialWrite: true }),
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    });
  } catch (cause) {
    const isTimeout = cause instanceof DOMException && cause.name === "TimeoutError";
    return {
      ok: false,
      error: {
        kind: isTimeout ? "timeout" : "unreachable",
        message: isTimeout
          ? `${serviceLabel(service)} did not confirm within ${WRITE_TIMEOUT_MS}ms; the change may still have been applied, so check before retrying`
          : `${serviceLabel(service)} is unreachable at ${serviceUrl(service)}`,
      },
    };
  }

  if (!response.ok) {
    const { detail, body: errorBody } = await readErrorDetail(response);
    return {
      ok: false,
      error: {
        kind: "http",
        status: response.status,
        message: detail
          ? `${serviceLabel(service)} rejected the write (${response.status}) — ${detail}`
          : `${serviceLabel(service)} returned ${response.status} for ${path}`,
        body: errorBody,
        tenantContext: tenantContextSignal(response),
      },
    };
  }

  // 204 is a success with no body, and several tenant-entity-registry-svc
  // writes use it — lifecycle transitions, status transitions, and both
  // end-dating routes. Parsing it as JSON would report a completed write as
  // `malformed`, i.e. an outright failure, which is the worst possible reading
  // of "it worked".
  if (response.status === 204 || response.headers.get("content-length") === "0") {
    return { ok: true, status: response.status, data: undefined as T };
  }

  try {
    return { ok: true, status: response.status, data: (await response.json()) as T };
  } catch {
    return {
      ok: false,
      error: { kind: "malformed", message: `${serviceLabel(service)} returned a non-JSON body for ${path}` },
    };
  }
}

