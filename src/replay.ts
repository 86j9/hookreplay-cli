import { signPayload } from "./hmac.ts";
import type { WebhookEvent } from "./events.ts";

export type ReplayOptions = {
  endpoint: string;
  secret: string;
  timeoutMs?: number;
  maxAttempts?: number;
  now?: () => number;
};

export type ReplayResult = {
  id: string;
  status: number;
  attempts: number;
  ok: boolean;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function replayEvent(event: WebhookEvent, options: ReplayOptions): Promise<ReplayResult> {
  const body = JSON.stringify({
    id: event.id,
    event: event.event,
    payload: event.payload,
    timestamp: event.timestamp ?? null
  });
  const maxAttempts = Math.max(1, options.maxAttempts ?? 1);
  let lastStatus = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const timestamp = Math.floor((options.now ?? Date.now)() / 1000);
    const signature = signPayload({ secret: options.secret, timestamp, body });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 5000);

    try {
      const response = await fetch(options.endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-hookreplay-event": event.event,
          "x-hookreplay-timestamp": String(timestamp),
          "x-hookreplay-signature": signature
        },
        body,
        signal: controller.signal
      });
      lastStatus = response.status;
      if (response.ok) {
        return { id: event.id, status: lastStatus, attempts: attempt, ok: true };
      }
      if (response.status < 500) {
        break;
      }
    } catch (error) {
      if (attempt === maxAttempts) {
        throw error;
      }
    } finally {
      clearTimeout(timer);
    }

    if (attempt < maxAttempts) {
      await sleep(100 * attempt);
    }
  }

  return { id: event.id, status: lastStatus, attempts: maxAttempts, ok: false };
}
