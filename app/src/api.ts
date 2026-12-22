/** Why a request to the Worker gave no usable answer. */
export type ApiProblem =
  | { kind: "signed-out" }
  | { kind: "unreachable" }
  /** e.g. daily_limit (429), llm_unavailable (502); "unreadable" when a 2xx answer is not what was asked for. */
  | { kind: "error"; status: number; error: string | null };

export type ApiResult<T> = { kind: "ok"; body: T } | ApiProblem;

/** Calls the Worker with the Access cookie; `read` turns the answer into T, or null if it does not fit. */
export async function callApi<T>(
  apiUrl: string,
  method: "GET" | "POST" | "PATCH",
  path: string,
  /** Sent as JSON; undefined sends none. */
  body: unknown,
  read: (fields: Record<string, unknown>) => T | null,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetchFn(new URL(path, apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`), {
      method,
      credentials: "include",
      headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    return { kind: "unreachable" };
  }
  if (res.status === 401 || res.status === 403) return { kind: "signed-out" };
  const json: unknown = await res.json().catch(() => null);
  const fields = typeof json === "object" && json !== null ? (json as Record<string, unknown>) : {};
  if (!res.ok) return { kind: "error", status: res.status, error: typeof fields.error === "string" ? fields.error : null };
  const value = read(fields);
  return value === null ? { kind: "error", status: res.status, error: "unreadable" } : { kind: "ok", body: value };
}

export function postJson<T>(
  apiUrl: string,
  path: string,
  body: unknown,
  read: (fields: Record<string, unknown>) => T | null,
  fetchFn?: typeof fetch,
): Promise<ApiResult<T>> {
  return callApi(apiUrl, "POST", path, body, read, fetchFn);
}
