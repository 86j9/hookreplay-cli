import { readFile } from "node:fs/promises";

export type WebhookEvent = {
  id: string;
  event: string;
  payload: unknown;
  timestamp?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function readEvents(path: string): Promise<WebhookEvent[]> {
  const text = await readFile(path, "utf8");
  return parseEvents(text, path);
}

export function parseEvents(text: string, source = "events.jsonl"): WebhookEvent[] {
  const events: WebhookEvent[] = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line.length === 0) {
      continue;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      throw new Error(`${source}:${index + 1}: invalid JSON`);
    }
    if (!isRecord(raw)) {
      throw new Error(`${source}:${index + 1}: event must be an object`);
    }
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : `evt_${index + 1}`;
    const event = typeof raw.event === "string" && raw.event.length > 0 ? raw.event : "unknown";
    const timestamp =
      typeof raw.timestamp === "number" && Number.isFinite(raw.timestamp) ? raw.timestamp : undefined;
    const payload = "payload" in raw ? raw.payload : raw;
    events.push(timestamp === undefined ? { id, event, payload } : { id, event, payload, timestamp });
  }
  return events;
}
