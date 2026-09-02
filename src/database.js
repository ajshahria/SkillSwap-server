const { MongoClient, ServerApiVersion } = require("mongodb");
const { env } = require("./config");
const client = new MongoClient(env.mongoUri, { serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true } });
let connectionPromise;
let collections;
async function connectDatabase() {
  if (!connectionPromise) connectionPromise = client.connect().then(async () => {
    const database = client.db(env.databaseName);
    collections = {
      users: database.collection("users"), tasks: database.collection("tasks"),
      proposals: database.collection("proposals"), payments: database.collection("payments"), reviews: database.collection("reviews"),
    };
    await Promise.all([
      collections.users.createIndex({ email: 1 }, { unique: true }),
      collections.tasks.createIndex({ status: 1, createdAt: -1 }),
      collections.proposals.createIndex({ task_id: 1, freelancer_email: 1 }, { unique: true }),
      collections.payments.createIndex({ transaction_id: 1 }, { unique: true }),
      collections.reviews.createIndex({ task_id: 1, reviewer_email: 1, reviewee_email: 1 }, { unique: true }),
    ]);
    return collections;
  });
  return connectionPromise;
}
async function getCollections() {
  if (!collections) await connectDatabase();
  return collections;
}
module.exports = { client, connectDatabase, getCollections };
