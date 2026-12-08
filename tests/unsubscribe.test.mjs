import test from "node:test";
import assert from "node:assert/strict";

process.env.NEXTAUTH_SECRET ||= "test-secret-for-unsubscribe-tokens";

const { readUnsubscribeToken, unsubscribeToken } = await import("@/lib/email/unsubscribe");

test("a token round-trips to the customer it was made for", () => {
  const token = unsubscribeToken("user-123");
  assert.equal(readUnsubscribeToken(token), "user-123");
});

test("two customers never share a token", () => {
  assert.notEqual(unsubscribeToken("user-a"), unsubscribeToken("user-b"));
});

test("editing the id in the link does not unsubscribe somebody else", () => {
  const token = unsubscribeToken("user-123");
  const [, signature] = token.split(".");
  // Swap in another customer's id, keeping the original signature.
  const forged = `${Buffer.from("user-999").toString("base64url")}.${signature}`;
  assert.equal(readUnsubscribeToken(forged), null);
});

test("a tampered signature is refused", () => {
  const token = unsubscribeToken("user-123");
  const [id, signature] = token.split(".");
  const flipped = signature.slice(0, -1) + (signature.endsWith("A") ? "B" : "A");
  assert.equal(readUnsubscribeToken(`${id}.${flipped}`), null);
});

test("rubbish in the URL is refused rather than throwing", () => {
  for (const bad of ["", null, undefined, "nonsense", "a.b", "....", "only-one-part"]) {
    assert.equal(readUnsubscribeToken(bad), null, JSON.stringify(bad));
  }
});

test("a signature of the wrong length is refused", () => {
  const [id] = unsubscribeToken("user-123").split(".");
  assert.equal(readUnsubscribeToken(`${id}.short`), null);
});
