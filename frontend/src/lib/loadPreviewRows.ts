// A sleeping free backend can take longer than a single browser request.
// Only retry public reads on transport errors and temporary gateway failures.
export async function loadPreviewRows<T>(
  url: string, signal: AbortSignal,
  read: (url: string, options: {signal: AbortSignal; timeoutMs: number; retries: number}) => Promise<Response>,
  onRetry: () => void,
): Promise<T[]> {
  for (const delay of [0, 3000, 12000, 25000]) {
    if (signal.aborted) throw signal.reason;
    if (delay) {
      onRetry();
      await new Promise<void>((resolve, reject) => {
        const stop = () => { clearTimeout(timer); reject(signal.reason); };
        const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, delay);
        signal.addEventListener('abort', stop, { once: true });
      });
    }
    if (signal.aborted) throw signal.reason;
    let response: Response;
    try {
      response = await read(url, { signal, timeoutMs: 12000, retries: 0 });
    } catch (error) {
      if (signal.aborted) throw error;
      continue;
    }
    if ([502, 503, 504].includes(response.status)) {
      await response.body?.cancel().catch(() => {});
      continue;
    }
    if (!response.ok) throw new Error('Catalogue request failed: ' + response.status);
    let rows: unknown;
    try {
      rows = await response.json();
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      // A disconnected stream may fail after HTTP headers have arrived.
      if (error instanceof TypeError) continue;
      throw error;
    }
    if (signal.aborted) throw signal.reason;
    if (!Array.isArray(rows)) throw new Error('Invalid catalogue data');
    return rows;
  }
  throw new Error('Catalogue temporarily unavailable');
}
