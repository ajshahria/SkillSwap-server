require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { env } = require("./config");
const { connectDatabase } = require("./database");
const { HttpError, asyncHandler, notFound, errorHandler } = require("./http");
const app = express(); app.disable("x-powered-by");
app.use(cors({ credentials: true, origin(origin, callback) {
  if (!origin || env.clientOrigins.includes(origin.replace(/\/$/, ""))) return callback(null, true);
  callback(new HttpError(403, "Origin is not allowed"));
} }));
// Must come before the JSON parser: Stripe signs the raw bytes of the body.
app.use("/api", require("./routes/webhooks"));
app.use(express.json({ limit: "64kb" }));
app.get("/", (_req, res) => res.json({ name: "SkillSwap API", status: "ok" }));
app.get("/health", asyncHandler(async (_req, res) => {
  await connectDatabase();
  res.json({ status: "ok", database: "connected", paymentsConfigured: Boolean(env.stripeSecretKey), webhooksConfigured: Boolean(env.stripeWebhookSecret) });
}));
for (const name of ["users", "tasks", "projects", "proposals", "payments", "subscriptions", "reviews", "notifications", "stats"]) {
  app.use("/api", require(`./routes/${name}`));
}
app.use(notFound); app.use(errorHandler);
module.exports = app;
