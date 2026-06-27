# hookreplay-cli

Replay JSONL webhook events against a local endpoint with HMAC-SHA256 signatures.

## Usage

```sh
export HOOK_SECRET=local-dev-secret
node --experimental-strip-types src/cli.ts events.jsonl --secret-env HOOK_SECRET
```

Each line in the file is one event:

```json
{"id":"evt_1","event":"push","payload":{"ref":"main"}}
```

Requests include `x-hookreplay-event`, `x-hookreplay-timestamp`, and `x-hookreplay-signature` headers.

Run `npm test` to execute the test suite.
