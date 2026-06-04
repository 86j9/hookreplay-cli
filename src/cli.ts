import { parseArgs } from "node:util";
import { readEvents } from "./events.ts";
import { replayEvent } from "./replay.ts";

type CliOptions = {
  file: string;
  endpoint: string;
  secretEnv: string;
  timeoutMs: number;
  maxAttempts: number;
  dryRun: boolean;
};

export function parseCli(argv: string[]): CliOptions {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      endpoint: { type: "string", default: "http://127.0.0.1:8080/hook" },
      "secret-env": { type: "string", default: "HOOK_SECRET" },
      timeout: { type: "string", default: "5000" },
      attempts: { type: "string", default: "1" },
      "dry-run": { type: "boolean", default: false }
    }
  });

  if (positionals.length !== 1) {
    throw new Error("usage: hookreplay <events.jsonl> [--secret-env HOOK_SECRET]");
  }

  const timeoutMs = Number(values.timeout);
  const maxAttempts = Number(values.attempts);
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error("--timeout must be a positive integer");
  }
  if (!Number.isInteger(maxAttempts) || maxAttempts <= 0) {
    throw new Error("--attempts must be a positive integer");
  }

  return {
    file: positionals[0],
    endpoint: String(values.endpoint),
    secretEnv: String(values["secret-env"]),
    timeoutMs,
    maxAttempts,
    dryRun: Boolean(values["dry-run"])
  };
}

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const options = parseCli(argv);
  const secret = process.env[options.secretEnv];
  if (!secret) {
    console.error(`missing secret environment variable: ${options.secretEnv}`);
    return 2;
  }

  const events = await readEvents(options.file);
  let failures = 0;

  for (const event of events) {
    if (options.dryRun) {
      console.log(JSON.stringify({ id: event.id, event: event.event, dryRun: true }));
      continue;
    }
    try {
      const result = await replayEvent(event, {
        endpoint: options.endpoint,
        secret,
        timeoutMs: options.timeoutMs,
        maxAttempts: options.maxAttempts
      });
      console.log(JSON.stringify(result));
      if (!result.ok) {
        failures += 1;
      }
    } catch (error) {
      failures += 1;
      const message = error instanceof Error ? error.message : String(error);
      console.error(JSON.stringify({ id: event.id, error: message }));
    }
  }

  return failures === 0 ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => {
    process.exitCode = code;
  }).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
