const required = ["MONGO_URI", "CLIENT_URL"];
for (const name of required) {
  if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}
const clientOrigins = process.env.CLIENT_URL.split(",").map((origin) => origin.trim().replace(/\/$/, "")).filter(Boolean);
const env = {
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI,
  databaseName: process.env.DB_NAME || "skill-swap",
  clientOrigins,
  primaryClientUrl: clientOrigins[0],
  stripeSecretKey: process.env.STRIPE_SECRET_KEY,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
};
module.exports = { env };
