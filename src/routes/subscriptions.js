const express = require("express");
const { getCollections } = require("../database");
const { env } = require("../config");
const { authenticate, allowRoles } = require("../auth");
const { HttpError, asyncHandler } = require("../http");
const { requireStripe } = require("../stripe");
const { plans, planFor, startOfMonth } = require("../plans");
const { fulfillCheckout, endSubscription } = require("../services/fulfillment");
const router = express.Router();
router.get("/plans", (_req, res) => res.json(Object.values(plans)));
router.use("/subscriptions", authenticate, allowRoles("freelancer"));
router.get("/subscriptions/me", asyncHandler(async (req, res) => {
  const { proposals } = await getCollections();
  const used = await proposals.countDocuments({ freelancer_email: req.user.email, submitted_at: { $gte: startOfMonth() } });
  res.json({ plan: planFor(req.user), used, canCancel: Boolean(req.user.stripe_subscription_id) });
}));
router.post("/subscriptions/checkout", asyncHandler(async (req, res) => {
  const plan = plans[req.body.planId];
  if (!plan || !plan.price) throw new HttpError(400, "Choose a paid plan");
  if (req.user.isDemo) throw new HttpError(403, "Demo accounts cannot change plan");
  if (req.user.stripe_subscription_id) throw new HttpError(409, "Cancel your current plan before choosing another");
  const session = await requireStripe().checkout.sessions.create({
    mode: "subscription", customer_email: req.user.email,
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: plan.price * 100, recurring: { interval: "month" }, product_data: { name: `SkillSwap ${plan.name}` } } }],
    metadata: { kind: "subscription", planId: plan.id, userId: req.user._id.toString() },
    success_url: `${env.primaryClientUrl}/pricing/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.primaryClientUrl}/pricing`,
  }); res.status(201).json({ url: session.url });
}));
router.post("/subscriptions/confirm", asyncHandler(async (req, res) => {
  const sessionId = String(req.body.sessionId || ""); if (!sessionId.startsWith("cs_")) throw new HttpError(400, "Invalid checkout session");
  const session = await requireStripe().checkout.sessions.retrieve(sessionId);
  if (session.metadata?.kind !== "subscription" || session.metadata.userId !== req.user._id.toString()) throw new HttpError(404, "Subscription not found for this account");
  const result = await fulfillCheckout(session);
  if (!result.planId) throw new HttpError(409, "Payment is not complete yet");
  res.json(result);
}));
router.post("/subscriptions/cancel", asyncHandler(async (req, res) => {
  const subscriptionId = req.user.stripe_subscription_id;
  if (!subscriptionId) throw new HttpError(409, "There is no paid plan to cancel");
  await requireStripe().subscriptions.cancel(subscriptionId);
  await endSubscription(subscriptionId); res.json({ success: true });
}));
module.exports = router;
