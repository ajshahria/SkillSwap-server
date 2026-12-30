const express = require("express");
const { env } = require("../config");
const { asyncHandler, HttpError } = require("../http");
const { requireStripe } = require("../stripe");
const { fulfillCheckout, endSubscription } = require("../services/fulfillment");
const router = express.Router();
router.post("/webhooks/stripe", express.raw({ type: "application/json" }), asyncHandler(async (req, res) => {
  if (!env.stripeWebhookSecret) throw new HttpError(503, "Webhooks are not configured");
  let event;
  try { event = requireStripe().webhooks.constructEvent(req.body, req.headers["stripe-signature"], env.stripeWebhookSecret); }
  catch { throw new HttpError(400, "Invalid webhook signature"); }
  if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) await fulfillCheckout(event.data.object);
  if (event.type === "customer.subscription.deleted") await endSubscription(event.data.object.id);
  res.json({ received: true });
}));
module.exports = router;
