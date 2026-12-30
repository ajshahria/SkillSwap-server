const http = require("node:http");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const { generateKeyPair, exportJWK, SignJWT } = require("jose-cjs");
const request = require("supertest");

// Boots the real app: a real MongoDB (in memory) and a real JWKS endpoint, so the tests
// exercise token verification, indexes and transactions instead of mocks.
async function start() {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA");
  const jwk = { ...(await exportJWK(publicKey)), kid: "test", alg: "EdDSA" };
  const jwksServer = http.createServer((_req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ keys: [jwk] })); });
  await new Promise((resolve) => jwksServer.listen(0, "127.0.0.1", resolve));
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  Object.assign(process.env, {
    MONGO_URI: mongo.getUri(), DB_NAME: "test", CLIENT_URL: `http://127.0.0.1:${jwksServer.address().port}`,
    STRIPE_SECRET_KEY: "sk_test_unit", STRIPE_WEBHOOK_SECRET: "whsec_unit",
  });
  const app = require("../src/app");
  const { client, connectDatabase } = require("../src/database");
  const { stripe } = require("../src/stripe");
  const collections = await connectDatabase();
  const sign = (email, key = privateKey) => new SignJWT({ email }).setProtectedHeader({ alg: "EdDSA", kid: "test" }).setExpirationTime("5m").sign(key);

  async function user(role, fields = {}) {
    const email = `${role}-${Math.random().toString(36).slice(2)}@example.com`;
    const doc = { email, name: `${role} person`, role, isBlocked: false, plan: role === "freelancer" ? "freelancer_basic" : "", createdAt: new Date(), ...fields };
    await collections.users.insertOne(doc);
    const token = await sign(email);
    const call = (method) => (path, body) => { const pending = request(app)[method](path).set("authorization", `Bearer ${token}`); return body ? pending.send(body) : pending; };
    return { ...doc, get: call("get"), post: call("post"), patch: call("patch"), delete: call("delete") };
  }
  const taskBody = (fields) => ({ title: "Build a landing page", category: "Development", description: "A responsive landing page with accessible navigation.", budget: 200, deadline: new Date(Date.now() + 5 * 86400000).toISOString(), ...fields });
  async function taskWithProposal(client_, freelancer) {
    const task = await client_.post("/api/tasks", taskBody());
    const proposal = await freelancer.post("/api/proposals", { taskId: task.body.insertedId, proposedBudget: 180, estimatedDays: 3, coverNote: "I can build this quickly and carefully." });
    return { taskId: task.body.insertedId, proposalId: proposal.body.insertedId };
  }
  const session = ({ taskId, proposalId }, fields = {}) => ({ id: "cs_test", object: "checkout.session", payment_status: "paid", payment_intent: `pi_${proposalId}`, amount_total: 18000, metadata: { kind: "task", taskId, proposalId }, ...fields });
  function webhook(object, { type = "checkout.session.completed", secret = "whsec_unit" } = {}) {
    const payload = JSON.stringify({ id: "evt_test", object: "event", type, data: { object } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
    return request(app).post("/api/webhooks/stripe").set("content-type", "application/json").set("stripe-signature", signature).send(payload);
  }
  async function stop() { await client.close(); await mongo.stop(); jwksServer.closeAllConnections(); await new Promise((resolve) => jwksServer.close(resolve)); }
  return { app, collections, stripe, request, sign, user, taskBody, taskWithProposal, session, webhook, stop };
}
module.exports = { start };
