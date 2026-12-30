import { afterEach, describe, expect, it, vi } from "vitest";
import { sendMail } from "../src/lib/mail";

describe("sendMail", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("releases a successful Mailgun response body after receiving headers", async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      body: { cancel },
    });
    vi.stubGlobal("fetch", fetchMock);

    await sendMail(
      {
        MAILGUN_API_KEY: "test-key",
        MAILGUN_SENDER_DOMAIN: "mg.example.com",
        DEFAULT_FROM_EMAIL: "noreply@example.com",
      } as never,
      "student@example.com",
      "Invitation",
      ["Review your invitation"],
    );

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("requires Mailgun in production", async () => {
    await expect(
      sendMail(
        {
          ENVIRONMENT: "production",
          DEFAULT_FROM_EMAIL: "noreply@mg.example.com",
        } as never,
        "student@example.com",
        "Invitation",
        ["Review your invitation"],
      ),
    ).rejects.toThrow("MAILGUN_API_KEY is required for production email delivery");
  });

  it("fails clearly when local email delivery is not configured", async () => {
    await expect(
      sendMail(
        { ENVIRONMENT: "development" } as never,
        "student@example.com",
        "Verify",
        ["Open the verification link"],
      ),
    ).rejects.toThrow("MAILGUN_API_KEY is required for email delivery");
  });

  describe("Cloudflare transport for invitations", () => {
    const CLOUDFLARE_ENV = {
      INVITATION_EMAIL_TRANSPORT: "cloudflare",
      INVITATION_EMAIL_FROM: "noreply@example.com",
      MAILGUN_API_KEY: "test-key",
    };

    it("sends invitations through the binding, not Mailgun", async () => {
      const send = vi.fn().mockResolvedValue({ messageId: "m-1" });
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);

      await sendMail(
        { ...CLOUDFLARE_ENV, INVITATION_EMAIL: { send } } as never,
        "student@example.com",
        "Invitation",
        ["line 1", "line 2"],
        { purpose: "invitation" },
      );

      expect(send).toHaveBeenCalledWith({
        to: "student@example.com",
        from: { email: "noreply@example.com", name: "VideoQ" },
        subject: "Invitation",
        text: "line 1\nline 2",
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("keeps other mail on Mailgun even when invitations use Cloudflare", async () => {
      const send = vi.fn();
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, body: null });
      vi.stubGlobal("fetch", fetchMock);

      await sendMail(
        { ...CLOUDFLARE_ENV, INVITATION_EMAIL: { send } } as never,
        "student@example.com",
        "Sign-in link",
        ["link"],
      );

      expect(send).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    it("uses Mailgun for invitations unless the transport is opted in", async () => {
      const send = vi.fn();
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, body: null });
      vi.stubGlobal("fetch", fetchMock);

      await sendMail(
        { MAILGUN_API_KEY: "test-key", INVITATION_EMAIL: { send } } as never,
        "student@example.com",
        "Invitation",
        ["link"],
        { purpose: "invitation" },
      );

      expect(send).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    it("fails clearly when the binding is missing", async () => {
      await expect(
        sendMail(CLOUDFLARE_ENV as never, "student@example.com", "Invitation", ["link"], {
          purpose: "invitation",
        }),
      ).rejects.toThrow("INVITATION_EMAIL binding and INVITATION_EMAIL_FROM are required");
    });

    it("keeps only the error code when the binding echoes private content", async () => {
      const link = "https://videoq.example/course-invitations/secret-token";
      const send = vi.fn().mockRejectedValue(
        Object.assign(new Error(`rejected student@example.com ${link}`), { code: "E_RECIPIENT_SUPPRESSED" }),
      );

      const failure = await sendMail(
        { ...CLOUDFLARE_ENV, INVITATION_EMAIL: { send } } as never,
        "student@example.com",
        "Invitation",
        [link],
        { purpose: "invitation" },
      ).catch((error: unknown) => error);

      expect(String(failure)).toBe("Error: Cloudflare email send failed (E_RECIPIENT_SUPPRESSED)");
      expect((failure as Error).cause).toBeUndefined();
    });

    it("does not copy an unexpected error code into the message", async () => {
      const send = vi.fn().mockRejectedValue(Object.assign(new Error("x"), { code: "student@example.com" }));

      await expect(
        sendMail({ ...CLOUDFLARE_ENV, INVITATION_EMAIL: { send } } as never, "student@example.com", "Invitation", ["link"], {
          purpose: "invitation",
        }),
      ).rejects.toThrow("Cloudflare email send failed (unknown)");
    });
  });
});
