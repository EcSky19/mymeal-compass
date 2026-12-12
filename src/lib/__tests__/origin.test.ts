import { afterEach, describe, expect, it } from "vitest";
import { publicOrigin } from "../origin";

const h = (o: Record<string, string>) => new Headers(o);

describe("publicOrigin", () => {
  afterEach(() => { delete process.env.SITE_URL; });
  it("prefers SITE_URL", () => {
    process.env.SITE_URL = "https://mymealcompass.mingly.ai/";
    expect(publicOrigin(h({ host: "0.0.0.0:3000" }), "http://0.0.0.0:3000/auth/callback")).toBe("https://mymealcompass.mingly.ai");
  });
  it("uses the forwarded host and scheme from Nginx", () => {
    expect(publicOrigin(h({ host: "127.0.0.1:3710", "x-forwarded-host": "example.com", "x-forwarded-proto": "https" }), "http://0.0.0.0:3000/x")).toBe("https://example.com");
  });
  it("never returns the container's 0.0.0.0 address when a real host is known", () => {
    expect(publicOrigin(h({ host: "localhost:3000" }), "http://0.0.0.0:3000/x")).toBe("http://localhost:3000");
  });
});
