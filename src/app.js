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
app.use(express.json({ limit: "64kb" }));
app.use(asyncHandler(async (_req, _res, next) => { await connectDatabase(); next(); }));
app.get("/", (_req, res) => res.json({ name: "SkillSwap API", status: "ok" }));
app.get("/health", asyncHandler(async (_req, res) => { await connectDatabase(); res.json({ status: "ok", database: "connected", paymentsConfigured: Boolean(env.stripeSecretKey) }); }));
app.use("/api", require("./routes/users")); app.use("/api", require("./routes/tasks")); app.use("/api", require("./routes/proposals"));
app.use("/api", require("./routes/payments")); app.use("/api", require("./routes/reviews")); app.use("/api", require("./routes/stats"));
app.use(notFound); app.use(errorHandler);
module.exports = app;
