import { describe, expect, it } from "vitest";
import { assertPublicDestination, isPrivateAddress, isPublicHttpsUrl } from "../src/shared/public-https-url";
import { moodleUrlSchema, pairingRequestSchema } from "../src/shared/moodle-pairing-policy";
import { materialsServiceSchema } from "../src/shared/lms-contracts";

describe("isPublicHttpsUrl", () => {
  it.each([
    "https://moodle.example.com", "https://moodle.example.com/academy", "https://lms.school.ac.jp:443/",
  ])("accepts %s", url => expect(isPublicHttpsUrl(url)).toBe(true));
  it.each([
    "http://moodle.example.com", "https://127.0.0.1/", "https://10.0.0.5:8443/moodle", "https://169.254.169.254/",
    "https://localhost/", "https://[::1]/", "https://0x7f.1/", "https://2130706433/", "https://moodle/", "https://moodle.internal/",
    "https://moodle.local/", "https://moodle.example.com:8443/", "https://user:pw@moodle.example.com/", "https://192.168.1.10/",
  ])("rejects %s", url => expect(isPublicHttpsUrl(url)).toBe(false));
});

describe("schemas", () => {
  it("moodleUrlSchema rejects internal hosts", () => {
    expect(moodleUrlSchema.safeParse("https://moodle.example.com/").success).toBe(true);
    expect(moodleUrlSchema.safeParse("https://169.254.169.254/").success).toBe(false);
  });
  it("materials service endpoints reject internal hosts", () => {
    const ok = "https://moodle.example.com/service";
    expect(materialsServiceSchema.safeParse({ tokenEndpoint: ok, endpoint: ok }).success).toBe(true);
    expect(materialsServiceSchema.safeParse({ tokenEndpoint: ok, endpoint: "https://10.0.0.1/x" }).success).toBe(false);
  });
  it("pairing requests validate the Moodle URL and any PKCE challenge (materials pairing requires one at issue time)", () => {
    expect(pairingRequestSchema.safeParse({ moodleUrl: "https://moodle.example.com" }).success).toBe(true);
    expect(pairingRequestSchema.safeParse({ moodleUrl: "https://moodle.example.com", codeChallenge: "a".repeat(43) }).success).toBe(true);
    expect(pairingRequestSchema.safeParse({ moodleUrl: "https://moodle.example.com", codeChallenge: "short" }).success).toBe(false);
    expect(pairingRequestSchema.safeParse({ moodleUrl: "https://10.0.0.5", codeChallenge: "a".repeat(43) }).success).toBe(false);
  });
});

describe("resolved destinations", () => {
  it("flags private addresses", () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.0.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"])
      expect(isPrivateAddress(a)).toBe(true);
    for (const a of ["93.184.216.34", "2606:4700:4700::1111"]) expect(isPrivateAddress(a)).toBe(false);
  });
  it("rejects public names that resolve to internal addresses (DNS rebinding)", async () => {
    const url = "https://moodle.example.com/x";
    await expect(assertPublicDestination(url, async () => ["10.0.0.5"])).rejects.toThrow();
    await expect(assertPublicDestination(url, async () => ["93.184.216.34", "127.0.0.1"])).rejects.toThrow();
    await expect(assertPublicDestination(url, async () => [])).rejects.toThrow();
    await expect(assertPublicDestination(url, async () => ["93.184.216.34"])).resolves.toBeUndefined();
    await expect(assertPublicDestination("https://127.0.0.1/", async () => ["93.184.216.34"])).rejects.toThrow();
  });
});
