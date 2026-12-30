const { MongoClient, ServerApiVersion } = require("mongodb");
const { env } = require("./config");
const client = new MongoClient(env.mongoUri, { serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true } });
const names = ["users", "tasks", "proposals", "payments", "reviews", "events"];
let connectionPromise;
let collections;
async function open() {
  await client.connect();
  const database = client.db(env.databaseName);
  const opened = Object.fromEntries(names.map((name) => [name, database.collection(name)]));
  await Promise.all([
    opened.users.createIndex({ email: 1 }, { unique: true }),
    opened.tasks.createIndex({ status: 1, createdAt: -1 }),
    opened.tasks.createIndex({ client_id: 1, createdAt: -1 }),
    opened.proposals.createIndex({ task_id: 1, freelancer_email: 1 }, { unique: true }),
    opened.proposals.createIndex({ freelancer_email: 1, submitted_at: -1 }),
    opened.payments.createIndex({ transaction_id: 1 }, { unique: true }),
    opened.reviews.createIndex({ task_id: 1, reviewer_email: 1, reviewee_email: 1 }, { unique: true }),
    opened.events.createIndex({ task_id: 1, created_at: 1 }),
    opened.events.createIndex({ recipient_id: 1, created_at: -1 }),
  ]);
  collections = opened;
  return opened;
}
async function connectDatabase() {
  // Forget a failed attempt, otherwise one bad cold start breaks the instance for good.
  connectionPromise ||= open().catch((error) => { connectionPromise = undefined; throw error; });
  return connectionPromise;
}
async function getCollections() {
  return collections || connectDatabase();
}
module.exports = { client, connectDatabase, getCollections };
