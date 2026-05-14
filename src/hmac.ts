import { createHmac, timingSafeEqual } from "node:crypto";

export type SignatureOptions = {
  secret: string;
  timestamp: number;
  body: string;
};

export function signPayload(options: SignatureOptions): string {
  const mac = createHmac("sha256", options.secret);
  mac.update(`${options.timestamp}.${options.body}`);
  return `sha256=${mac.digest("hex")}`;
}

export function verifySignature(header: string | undefined, options: SignatureOptions): boolean {
  if (!header) {
    return false;
  }
  const expected = signPayload(options);
  const actualBuffer = Buffer.from(header, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (actualBuffer.length !== expectedBuffer.length) {
    return false;
  }
  return timingSafeEqual(actualBuffer, expectedBuffer);
}
