const test = require("node:test");
const assert = require("node:assert/strict");
const { validateTask, objectId, safeUrl } = require("../src/validation");
test("validateTask normalizes valid input", () => {
  const result = validateTask({ title: "Build a landing page", category: "Development", description: "Create a responsive product landing page with accessible navigation.", budget: "250", deadline: "2030-01-15" });
  assert.equal(result.budget, 250); assert.ok(result.deadline instanceof Date);
});
test("validation rejects unsafe IDs and URLs", () => {
  assert.throws(() => objectId("bad"), /invalid/); assert.throws(() => safeUrl("javascript:alert(1)", "url"), /HTTP/);
});
