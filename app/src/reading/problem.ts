import { strings } from "../strings";
import type { ApiResult } from "./api";

/** Why a book could not be read or stored, in words. */
export function problem(result: Exclude<ApiResult<unknown>, { kind: "ok" }>): string {
  const s = strings.reading;
  switch (result.kind) {
    case "signed-out":
      return s.signedOut;
    case "unreachable":
      return s.unreachable;
    case "timeout":
      return s.timeout;
    case "not-found":
      return s.notFound;
    case "error":
      if (result.error === "storage_not_configured") return s.notConfigured;
      return result.error === "catalogue_unavailable" ? s.catalogueUnavailable : s.server(result.status);
  }
}
