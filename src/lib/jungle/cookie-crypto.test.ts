import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { openSession, sealSession, xamanCookieOptions } from "./cookie-crypto.ts";

const SECRET = "test-cookie-secret-32-characters";

describe("xaman cookie encryption", () => {
  it("round-trips the session and keeps the user token out of the cookie", async () => {
    const session = { userToken: "user-token-value-abc", address: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh" };
    const sealed = await sealSession(session, SECRET);
    assert.equal(sealed.includes(session.userToken), false);
    assert.equal(sealed.includes(session.address), false);
    assert.deepEqual(await openSession(sealed, SECRET), session);
  });

  it("rejects a tampered cookie and the wrong secret", async () => {
    const sealed = await sealSession(
      { userToken: "another-token", address: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De" },
      SECRET,
    );
    const flipped = sealed.slice(0, -2) + (sealed.endsWith("a") ? "b" : "a") + sealed.slice(-1);
    await assert.rejects(() => openSession(flipped, SECRET));
    await assert.rejects(() => openSession(sealed, SECRET + "-other"));
    await assert.rejects(() => sealSession({ userToken: "x", address: "r" }, "short"));
  });

  it("sets HttpOnly, Secure, and SameSite=Strict", () => {
    const options = xamanCookieOptions();
    assert.equal(options.httpOnly, true);
    assert.equal(options.secure, true);
    assert.equal(options.sameSite, "strict");
    assert.equal(options.path, "/");
    assert.ok(options.maxAge > 0);
  });
});
