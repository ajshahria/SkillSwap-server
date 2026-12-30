const express = require("express");
const { getCollections } = require("../database");
const { env } = require("../config");
const { authenticate, allowRoles } = require("../auth");
const { HttpError, asyncHandler } = require("../http");
const { objectId } = require("../validation");
const { requireStripe } = require("../stripe");
const { fulfillCheckout } = require("../services/fulfillment");
const serialize = require("../serializers");
const router = express.Router();
router.post("/payments/checkout", authenticate, allowRoles("client"), asyncHandler(async (req, res) => {
  const proposalId = objectId(req.body.proposalId, "proposalId"); const { proposals, tasks } = await getCollections();
  const proposal = await proposals.findOne({ _id: proposalId, client_email: req.user.email, status: "pending" });
  if (!proposal) throw new HttpError(404, "Pending proposal not found");
  const task = await tasks.findOne({ _id: proposal.task_id, client_email: req.user.email, status: "open" });
  if (!task) throw new HttpError(409, "Task is no longer available for payment");
  const session = await requireStripe().checkout.sessions.create({
    mode: "payment", customer_email: req.user.email,
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(proposal.proposed_budget * 100), product_data: { name: task.title } } }],
    metadata: { kind: "task", taskId: task._id.toString(), proposalId: proposal._id.toString() },
    success_url: `${env.primaryClientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.primaryClientUrl}/dashboard/client/proposals?payment=cancelled`,
  }); res.status(201).json({ url: session.url });
}));
// Runs the same fulfilment as the webhook so the client sees the result immediately.
router.post("/payments/confirm-session", authenticate, allowRoles("client"), asyncHandler(async (req, res) => {
  const sessionId = String(req.body.sessionId || ""); if (!sessionId.startsWith("cs_")) throw new HttpError(400, "Invalid checkout session");
  const session = await requireStripe().checkout.sessions.retrieve(sessionId);
  const { proposals } = await getCollections();
  const owned = session.metadata?.proposalId && await proposals.findOne({ _id: objectId(session.metadata.proposalId), client_email: req.user.email });
  if (!owned) throw new HttpError(404, "Payment not found for this account");
  const result = await fulfillCheckout(session);
  if (!result.taskTitle) throw new HttpError(409, "Payment is not complete yet");
  res.json(result);
}));
router.get("/payments", authenticate, asyncHandler(async (req, res) => {
  const query = req.user.role === "admin" ? {} : req.user.role === "client" ? { client_email: req.user.email } : { freelancer_email: req.user.email };
  const { payments } = await getCollections();
  const rows = (await payments.find(query).sort({ paid_at: -1 }).toArray()).map(serialize.payment);
  const mask = req.user.isDemo && req.user.role === "admin";
  res.json(rows.map(({ client_email, freelancer_email, ...row }) => mask
    ? { ...row, clientEmail: serialize.maskEmail(client_email), freelancerEmail: serialize.maskEmail(freelancer_email) } : row));
}));
module.exports = router;
