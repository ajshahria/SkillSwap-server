const Stripe = require("stripe");
const { env } = require("./config");
const { HttpError } = require("./http");
const stripe = env.stripeSecretKey ? new Stripe(env.stripeSecretKey) : null;
function requireStripe() {
  if (!stripe) throw new HttpError(503, "Payments are not configured");
  return stripe;
}
module.exports = { stripe, requireStripe };
