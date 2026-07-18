// Extracts an actionable message from an error, including Node's AggregateError
// (thrown e.g. by axios/undici when a `localhost` target refuses BOTH the IPv6
// and IPv4 "Happy Eyeballs" connection attempts — i.e. a local service simply
// isn't running). Left unhandled, error.message on an AggregateError is just
// the bare string "AggregateError" with zero diagnostic value — the actual
// per-attempt reasons (e.g. "ECONNREFUSED 127.0.0.1:8000") live on its
// `.errors` array, which this unwraps.
export function describeError(error: any): string {
  if (error?.response?.data) {
    const data = error.response.data;
    return `${error.message} — ${typeof data === 'string' ? data : JSON.stringify(data)}`;
  }
  if (Array.isArray(error?.errors) && error.errors.length > 0) {
    const inner = error.errors
      .map((e: any) => e?.code ? `${e.code} ${e?.address ?? ''}${e?.port ? ':' + e.port : ''}`.trim() : (e?.message ?? String(e)))
      .join('; ');
    return `${error?.message || 'AggregateError'} (${inner})`;
  }
  return error?.code ?? error?.message ?? String(error);
}
