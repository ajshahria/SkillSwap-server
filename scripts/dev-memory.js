// Runs the API against a throwaway MongoDB with demo data. Used by the end-to-end tests,
// and handy for local work because it cannot touch a real database.
const { MongoMemoryReplSet } = require("mongodb-memory-server");
(async () => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ port: Number(process.env.MONGO_PORT) || 27099 }] });
  process.env.MONGO_URI = mongo.getUri();
  process.env.DB_NAME ||= "skill-swap-e2e";
  process.env.CLIENT_URL ||= "http://localhost:3000";
  process.env.STRIPE_SECRET_KEY = "sk_test_local";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_local";
  await require("./seed").seed();
  const app = require("../src/app");
  const { env } = require("../src/config");
  app.listen(env.port, () => console.log(`SkillSwap API with in-memory data on ${env.port}`));
})().catch((error) => { console.error(error); process.exit(1); });
