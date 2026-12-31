import { describe, expect, it } from "vitest";
import { secret } from "../src/env";

describe("secret", () => {
  it("reads plain strings and Secrets Store references", async () => {
    expect(await secret(" a@example.com ", "FORWARD_TO")).toBe("a@example.com");
    expect(await secret({ get: () => Promise.resolve("key-1") }, "MAILGUN_API_KEY")).toBe("key-1");
  });

  it("refuses a missing or empty value instead of sending to nowhere", async () => {
    await expect(secret(undefined, "FORWARD_TO")).rejects.toThrow("FORWARD_TO is not configured");
    await expect(secret({ get: () => Promise.resolve(" ") }, "FORWARD_TO")).rejects.toThrow("not configured");
  });
});
