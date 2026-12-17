import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { signPayload, verifySignature } from "../src/hmac.ts";
import { parseEvents } from "../src/events.ts";
import { replayEvent } from "../src/replay.ts";

test("signs and verifies a payload", () => {
  const options = { secret: "test-secret", timestamp: 1700000000, body: '{"ref":"main"}' };
  const signature = signPayload(options);
  assert.match(signature, /^sha256=[0-9a-f]{64}$/);
  assert.equal(verifySignature(signature, options), true);
});

test("rejects a modified body", () => {
  const options = { secret: "test-secret", timestamp: 1700000000, body: '{"ref":"main"}' };
  const signature = signPayload(options);
  assert.equal(verifySignature(signature, { ...options, body: '{"ref":"other"}' }), false);
});

test("parses jsonl events and fills defaults", () => {
  const events = parseEvents('{"event":"push","payload":{"ref":"main"}}\n\n{"id":"evt_2","event":"ping"}\n');
  assert.equal(events.length, 2);
  assert.equal(events[0].id, "evt_1");
  assert.equal(events[0].event, "push");
  assert.deepEqual(events[0].payload, { ref: "main" });
  assert.equal(events[1].id, "evt_2");
});

test("reports invalid jsonl lines", () => {
  assert.throws(() => parseEvents("{bad", "events.jsonl"), /events\.jsonl:1: invalid JSON/);
});

test("posts a signed event to an endpoint", async () => {
  const received: Array<{ headers: Record<string, string | string[] | undefined>; body: string }> = [];
  const server = createServer((request, response) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      body += chunk;
    });
    request.on("end", () => {
      received.push({ headers: request.headers, body });
      response.writeHead(204);
      response.end();
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address() as AddressInfo;
    const result = await replayEvent(
      { id: "evt_1", event: "push", payload: { ref: "main" } },
      {
        endpoint: `http://127.0.0.1:${address.port}/hook`,
        secret: "test-secret",
        now: () => 1700000000000
      }
    );

    assert.equal(result.ok, true);
    assert.equal(result.status, 204);
    assert.equal(received.length, 1);
    assert.equal(received[0].headers["x-hookreplay-event"], "push");
    assert.equal(received[0].headers["x-hookreplay-timestamp"], "1700000000");
    assert.match(String(received[0].headers["x-hookreplay-signature"]), /^sha256=/);
    assert.match(received[0].body, /"event":"push"/);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }
});

test("retries server errors before reporting failure", async () => {
  let requests = 0;
  const server = createServer((_request, response) => {
    requests += 1;
    response.writeHead(500);
    response.end("nope");
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    const address = server.address() as AddressInfo;
    const result = await replayEvent(
      { id: "evt_2", event: "push", payload: {} },
      {
        endpoint: `http://127.0.0.1:${address.port}/hook`,
        secret: "test-secret",
        maxAttempts: 2
      }
    );
    assert.equal(result.ok, false);
    assert.equal(result.status, 500);
    assert.equal(result.attempts, 2);
    assert.equal(requests, 2);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }
});
