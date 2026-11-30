export function apiErrorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const response = body as Record<string, unknown>;
  const message =
    typeof response.error === "string" && response.error.trim()
      ? response.error
      : typeof response.message === "string" && response.message.trim()
        ? response.message
        : fallback;
  const requestId = response.requestId;
  return message === "Internal server error" && typeof requestId === "string"
    ? `${message} (reference: ${requestId})`
    : message;
}
