const { test, before, after, describe } = require("node:test");
const assert = require("node:assert/strict");
const { ObjectId } = require("mongodb");
const { generateKeyPair } = require("jose-cjs");
const { start } = require("./helpers");
let t;
before(async () => { t = await start(); });
after(() => t.stop());

async function hire() {
  const client = await t.user("client"); const freelancer = await t.user("freelancer");
  const ids = await t.taskWithProposal(client, freelancer);
  await t.webhook(t.session(ids)).expect(200);
  return { client, freelancer, ...ids };
}

describe("authentication", () => {
  test("rejects missing tokens, foreign signatures and blocked users", async () => {
    await t.request(t.app).get("/api/users/me").expect(401);
    const user = await t.user("client");
    const { privateKey } = await generateKeyPair("EdDSA");
    await t.request(t.app).get("/api/users/me").set("authorization", `Bearer ${await t.sign(user.email, privateKey)}`).expect(401);
    await user.get("/api/users/me").expect(200);
    await t.collections.users.updateOne({ email: user.email }, { $set: { isBlocked: true } });
    await user.get("/api/users/me").expect(401);
  });
  test("a user cannot change role or plan through the profile endpoint", async () => {
    const user = await t.user("freelancer");
    await user.patch(`/api/users/${user._id}`, { name: "New name", role: "admin", plan: "freelancer_elite", isDemo: true }).expect(200);
    const saved = await t.collections.users.findOne({ _id: user._id });
    assert.deepEqual([saved.name, saved.role, saved.plan, saved.isDemo], ["New name", "freelancer", "freelancer_basic", undefined]);
  });
  test("the demo admin can look but not touch, and sees masked emails", async () => {
    const admin = await t.user("admin", { isDemo: true }); const victim = await t.user("client");
    await admin.patch(`/api/users/${victim._id}/block`, { isBlocked: true }).expect(403);
    const { body } = await admin.get("/api/users").expect(200);
    assert.ok(body.every((user) => /^.\*\*\*@/.test(user.email)));
  });
});

describe("public data", () => {
  test("task and freelancer responses contain no emails or deliverables", async () => {
    const { client, freelancer, taskId } = await hire();
    await freelancer.patch(`/api/projects/${taskId}/deliver`, { deliverable_url: "https://example.com/secret-work" }).expect(200);
    for (const path of ["/api/tasks?limit=100", `/api/tasks/currentTask/${taskId}`, "/api/freelancers", `/api/freelancers/${freelancer._id}`, "/api/stats"]) {
      const { text } = await t.request(t.app).get(path).expect(200);
      for (const secret of [client.email, freelancer.email, "secret-work"]) assert.ok(!text.includes(secret), `${path} leaks ${secret}`);
    }
  });
  test("search treats special characters as plain text", async () => {
    const client = await t.user("client");
    await client.post("/api/tasks", t.taskBody({ title: "Learn C++ (fast)" })).expect(201);
    const { body } = await t.request(t.app).get("/api/tasks").query({ search: "c++ (" }).expect(200);
    assert.equal(body.total, 1);
  });
  test("expired tasks are not listed as open and take no proposals", async () => {
    const client = await t.user("client"); const freelancer = await t.user("freelancer");
    await client.post("/api/tasks", t.taskBody({ deadline: "2020-01-01" })).expect(400);
    const { body } = await client.post("/api/tasks", t.taskBody({ title: "Soon to expire" })).expect(201);
    await t.collections.tasks.updateOne({ _id: new ObjectId(body.insertedId) }, { $set: { deadline: new Date(0) } });
    const list = await t.request(t.app).get("/api/tasks?status=open&limit=100").expect(200);
    assert.ok(!list.body.tasks.some((task) => task._id === body.insertedId));
    await freelancer.post("/api/proposals", { taskId: body.insertedId, proposedBudget: 10, estimatedDays: 1, coverNote: "I would love to do this one." }).expect(409);
  });
  test("unexpected errors do not leak details", async (context) => {
    context.mock.method(console, "error", () => {});
    context.mock.method(t.collections.tasks, "find", () => { throw new Error("connection to 10.0.0.1 failed"); });
    const { body } = await t.request(t.app).get("/api/tasks").expect(500);
    assert.equal(body.message, "Internal server error");
  });
});

describe("payments", () => {
  test("an unsigned or wrongly signed webhook changes nothing", async () => {
    const client = await t.user("client"); const ids = await t.taskWithProposal(client, await t.user("freelancer"));
    await t.webhook(t.session(ids), { secret: "whsec_wrong" }).expect(400);
    assert.equal(await t.collections.payments.countDocuments({ task_id: new ObjectId(ids.taskId) }), 0);
  });
  test("replayed and simultaneous webhooks record one payment", async () => {
    const client = await t.user("client"); const freelancer = await t.user("freelancer");
    const ids = await t.taskWithProposal(client, freelancer);
    const results = await Promise.all([1, 2, 3].map(() => t.webhook(t.session(ids))));
    assert.deepEqual(results.map((result) => result.status), [200, 200, 200]);
    await t.webhook(t.session(ids)).expect(200);
    const payments = await t.collections.payments.find({ task_id: new ObjectId(ids.taskId) }).toArray();
    assert.deepEqual(payments.map((row) => [row.payment_status, row.escrow_status, row.amount]), [["paid", "held", 180]]);
    assert.equal(await t.collections.events.countDocuments({ task_id: new ObjectId(ids.taskId), type: "hired" }), 1);
  });
  test("when two proposals are paid at once, one wins and the other is refunded once", async (context) => {
    const refunds = context.mock.method(t.stripe.refunds, "create", async () => ({ id: "re_1" }));
    const client = await t.user("client"); const first = await t.taskWithProposal(client, await t.user("freelancer"));
    const rival = await t.user("freelancer");
    const { body } = await rival.post("/api/proposals", { taskId: first.taskId, proposedBudget: 150, estimatedDays: 2, coverNote: "Another strong proposal for this work." }).expect(201);
    const second = { taskId: first.taskId, proposalId: body.insertedId };
    await Promise.all([t.webhook(t.session(first)).expect(200), t.webhook(t.session(second)).expect(200)]);
    const rows = await t.collections.payments.find({ task_id: new ObjectId(first.taskId) }).toArray();
    assert.deepEqual(rows.map((row) => row.payment_status).sort(), ["paid", "refunded"]);
    assert.equal(refunds.mock.callCount(), 1);
    assert.equal(await t.collections.proposals.countDocuments({ task_id: new ObjectId(first.taskId), status: "Accepted" }), 1);
  });
  test("paying a proposal that slipped in after the hire is refunded", async (context) => {
    context.mock.method(t.stripe.refunds, "create", async () => ({}));
    const { client, taskId, proposalId } = await hire();
    const { _id, ...accepted } = await t.collections.proposals.findOne({ _id: new ObjectId(proposalId) });
    const { insertedId } = await t.collections.proposals.insertOne({ ...accepted, freelancer_email: "late@example.com", status: "pending" });
    await t.webhook(t.session({ taskId, proposalId: insertedId.toString() })).expect(200);
    assert.equal((await t.collections.payments.findOne({ proposal_id: insertedId })).payment_status, "refunded");
    assert.equal((await client.get(`/api/projects/${taskId}`)).body.amount, 180);
  });
  test("a failed refund is retried by the next webhook delivery", async (context) => {
    context.mock.method(console, "error", () => {});
    let attempts = 0;
    context.mock.method(t.stripe.refunds, "create", async () => { attempts += 1; if (attempts === 1) throw new Error("Stripe is down"); return {}; });
    const client = await t.user("client"); const ids = await t.taskWithProposal(client, await t.user("freelancer"));
    await client.patch(`/api/proposals/${ids.proposalId}/reject`).expect(200);
    await t.webhook(t.session(ids)).expect(500);
    await t.webhook(t.session(ids)).expect(200);
    const row = await t.collections.payments.findOne({ task_id: new ObjectId(ids.taskId) });
    assert.equal(row.payment_status, "refunded");
  });
  test("only the paying client can confirm a session", async (context) => {
    const client = await t.user("client"); const ids = await t.taskWithProposal(client, await t.user("freelancer"));
    context.mock.method(t.stripe.checkout.sessions, "retrieve", async () => t.session(ids));
    await (await t.user("client")).post("/api/payments/confirm-session", { sessionId: "cs_test" }).expect(404);
    const { body } = await client.post("/api/payments/confirm-session", { sessionId: "cs_test" }).expect(200);
    assert.equal(body.status, "paid");
  });
});

describe("project workflow", () => {
  test("deliver, request changes, redeliver, approve, review", async () => {
    const { client, freelancer, taskId } = await hire(); const path = `/api/projects/${taskId}`;
    const status = async () => (await client.get(path).expect(200)).body;
    await client.patch(`${path}/approve`).expect(409);
    await client.post("/api/reviews", { taskId, rating: 5, comment: "Too early" }).expect(403);
    await freelancer.patch(`${path}/deliver`, { deliverable_url: "javascript:alert(1)" }).expect(400);
    await freelancer.patch(`${path}/deliver`, { deliverable_url: "https://example.com/v1" }).expect(200);
    assert.equal((await status()).task.status, "Submitted");
    await freelancer.patch(`${path}/approve`).expect(403);
    await client.patch(`${path}/request-changes`, { message: "Please make the header sticky." }).expect(200);
    await freelancer.patch(`${path}/deliver`, { deliverable_url: "https://example.com/v2" }).expect(200);
    assert.equal((await status()).escrowStatus, "held");
    await client.patch(`${path}/approve`).expect(200);
    await client.patch(`${path}/approve`).expect(409);
    await client.post("/api/reviews", { taskId, rating: 4, comment: "Good work overall" }).expect(201);
    await client.post("/api/reviews", { taskId, rating: 1, comment: "Changed my mind" }).expect(409);
    const project = await status();
    assert.equal(project.escrowStatus, "released");
    assert.deepEqual(project.timeline.map((event) => event.type), ["hired", "delivered", "changes_requested", "delivered", "approved", "reviewed"]);
    // A stored figure must not be trusted: older accounts still carry an invented one.
    await t.collections.users.updateOne({ _id: freelancer._id }, { $set: { completedJobs: 92 } });
    const { body: saved } = await client.get(`/api/freelancers/${freelancer._id}`).expect(200);
    assert.deepEqual([saved.completedJobs, saved.rating, saved.reviewCount], [1, 4, 1]);
  });
  test("outsiders cannot see a project or write in it", async () => {
    const { taskId } = await hire();
    for (const role of ["client", "freelancer"]) {
      const outsider = await t.user(role);
      await outsider.get(`/api/projects/${taskId}`).expect(404);
      await outsider.post(`/api/projects/${taskId}/messages`, { body: "Hello" }).expect(404);
    }
    const admin = await t.user("admin");
    await admin.get(`/api/projects/${taskId}`).expect(200);
    await admin.post(`/api/projects/${taskId}/messages`, { body: "Hello" }).expect(404);
  });
  test("messages notify the other person only", async () => {
    const { client, freelancer, taskId } = await hire();
    await client.patch("/api/notifications/read").expect(200);
    await freelancer.post(`/api/projects/${taskId}/messages`, { body: "First draft tomorrow" }).expect(201);
    const inbox = (await client.get("/api/notifications").expect(200)).body;
    assert.deepEqual([inbox.unread, inbox.items[0].type, inbox.items[0].body], [1, "message", "First draft tomorrow"]);
    await client.patch("/api/notifications/read").expect(200);
    assert.equal((await client.get("/api/notifications")).body.unread, 0);
    assert.ok(!(await freelancer.get("/api/notifications")).body.items.some((item) => item.type === "message"));
  });
  test("a funded task cannot be deleted, even by an admin", async () => {
    const { client, taskId } = await hire();
    await client.delete(`/api/tasks/${taskId}`).expect(409);
    await (await t.user("admin")).delete(`/api/tasks/${taskId}`).expect(409);
  });
});

describe("plans and matching", () => {
  test("the monthly proposal limit follows the plan", async () => {
    const client = await t.user("client"); const freelancer = await t.user("freelancer");
    const apply = async () => {
      const task = await client.post("/api/tasks", t.taskBody());
      return freelancer.post("/api/proposals", { taskId: task.body.insertedId, proposedBudget: 10, estimatedDays: 1, coverNote: "I would love to do this one." });
    };
    for (let count = 0; count < 5; count += 1) assert.equal((await apply()).status, 201);
    const blocked = await apply();
    assert.deepEqual([blocked.status, blocked.body.details.code], [403, "PROPOSAL_LIMIT"]);
    const subscription = { payment_status: "paid", subscription: "sub_1", metadata: { kind: "subscription", planId: "freelancer_growth", userId: freelancer._id.toString() } };
    await t.webhook(subscription).expect(200);
    assert.equal((await apply()).status, 201);
    await t.webhook({ id: "sub_1" }, { type: "customer.subscription.deleted" }).expect(200);
    await t.webhook(subscription).expect(200);
    assert.equal((await freelancer.get("/api/subscriptions/me")).body.plan.id, "freelancer_basic");
  });
  test("recommendations are ranked and skip tasks already applied to", async () => {
    const client = await t.user("client"); const freelancer = await t.user("freelancer", { skills: ["Svelte", "Rust"] });
    const add = async (title, skills) => (await client.post("/api/tasks", t.taskBody({ title, skills }))).body.insertedId;
    await add("Half match", ["Svelte", "Go"]); const best = await add("Full match", ["Svelte", "Rust"]); await add("No match", ["Cobol"]);
    const titles = async () => (await freelancer.get("/api/tasks/recommended").expect(200)).body.tasks.map((task) => task.title);
    assert.deepEqual(await titles(), ["Full match", "Half match"]);
    await freelancer.post("/api/proposals", { taskId: best, proposedBudget: 10, estimatedDays: 1, coverNote: "I would love to do this one." }).expect(201);
    assert.deepEqual(await titles(), ["Half match"]);
  });
});

describe("demo seed", () => {
  test("can run twice, leaves real users alone, and derives ratings from reviews", async () => {
    const { client, taskId } = await hire(); const { seed } = require("../scripts/seed");
    await seed(); const first = await t.collections.tasks.countDocuments();
    await seed(); assert.equal(await t.collections.tasks.countDocuments(), first);
    await client.get(`/api/projects/${taskId}`).expect(200);
    const { body: people } = await client.get("/api/freelancers").expect(200);
    const demo = people.find((person) => person.name === "Arif Hasan");
    assert.deepEqual([demo.rating, demo.reviewCount, demo.completedJobs], [4.5, 2, 2]);
  });
});
