import test from "node:test";
import assert from "node:assert/strict";

process.env.NEXTAUTH_SECRET = "test-secret-for-unit-tests";
process.env.IMAGEKIT_URL_ENDPOINT = "https://ik.imagekit.io/shop";

const { decryptField, encryptField, isEncrypted, maskValue } = await import("../src/lib/field-crypto.js");
const { detectImageType, safeFileName } = await import("../src/lib/image-file.js");
const { isOwnLoanDocumentUrl } = await import("../src/lib/loan-documents.js");
const { normalizePlanRates } = await import("../src/lib/loan-plans.js");

test("field encryption round-trips and passes old plain values through", () => {
  const stored = encryptField("1234567890");
  assert.ok(isEncrypted(stored));
  assert.notEqual(stored, encryptField("1234567890")); // random IV
  assert.equal(decryptField(stored), "1234567890");
  assert.equal(decryptField("1234567890"), "1234567890");
  assert.equal(decryptField(stored.slice(0, -4) + "AAAA"), null); // tampered
  assert.equal(maskValue("1234567890"), "••••••7890");
});

test("image type comes from the file bytes", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(detectImageType(png).ext, "png");
  assert.equal(detectImageType(jpg).ext, "jpg");
  assert.equal(detectImageType(Buffer.from("<svg onload=alert(1)></svg>   ")), null);
  assert.equal(safeFileName("../../evil<script>.php.png", "png"), "evil-script-php.png");
});

test("loan document URLs must be the customer's own uploads", () => {
  const ok = "https://ik.imagekit.io/shop/loans/user1/nid_front_1.jpg";
  assert.equal(isOwnLoanDocumentUrl(ok, "user1"), true);
  assert.equal(isOwnLoanDocumentUrl(ok, "user2"), false);
  assert.equal(isOwnLoanDocumentUrl("https://ik.imagekit.io/shop/loans/user1/../user2/a.jpg", "user1"), false);
  assert.equal(isOwnLoanDocumentUrl(ok + "?x=1", "user1"), false);
  assert.equal(isOwnLoanDocumentUrl("https://evil.com/shop/loans/user1/a.jpg", "user1"), false);
  assert.equal(isOwnLoanDocumentUrl("https://ik.imagekit.io/shop/loans/user1/sub/a.jpg", "user1"), false);
});

test("plan rates are validated", () => {
  assert.deepEqual(normalizePlanRates({ 3: 10, 6: "20", 0: 5, 99: 5, 4: -1 }), { 3: 10, 6: 20 });
  assert.equal(normalizePlanRates({}), null);
  assert.equal(normalizePlanRates([1, 2]), null);
});
