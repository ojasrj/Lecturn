import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const exchangeCodeForSession = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession } }),
}));
vi.mock("@/lib/env", () => ({
  serverEnv: () => ({ NEXT_PUBLIC_APP_URL: "https://lectern.example" }),
}));

import { GET } from "@/app/auth/callback/route";

const call = (query: string) =>
  GET(new NextRequest(`https://lectern.example/auth/callback${query}`));

describe("sign in callback", () => {
  beforeEach(() => exchangeCodeForSession.mockReset());

  it("signs in with a good code and goes to the app", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const response = await call("?code=abc");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(response.headers.get("location")).toBe("https://lectern.example/app");
  });

  it("sends a missing or rejected code back to sign in", async () => {
    expect((await call("")).headers.get("location")).toBe(
      "https://lectern.example/sign-in?error=link",
    );
    expect(exchangeCodeForSession).not.toHaveBeenCalled();

    exchangeCodeForSession.mockResolvedValue({ error: new Error("used") });
    expect((await call("?code=old")).headers.get("location")).toBe(
      "https://lectern.example/sign-in?error=link",
    );
  });

  it("never lets the request choose the destination", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const response = await call("?code=abc&next=https://evil.example&redirect_to=//evil.example");
    expect(response.headers.get("location")).toBe("https://lectern.example/app");
  });
});
