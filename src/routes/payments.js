const express = require("express");
const Stripe = require("stripe");
const { getCollections } = require("../database");
const { env } = require("../config");
const { authenticate, allowRoles } = require("../auth");
const { HttpError, asyncHandler } = require("../http");
const { objectId } = require("../validation");
const serialize = require("../serializers");
const router = express.Router();
const stripe = env.stripeSecretKey ? new Stripe(env.stripeSecretKey) : null;
function requireStripe() { if (!stripe) throw new HttpError(503, "Payments are not configured"); return stripe; }
router.post("/payments/checkout", authenticate, allowRoles("client"), asyncHandler(async (req, res) => {
  const proposalId = objectId(req.body.proposalId, "proposalId"); const { proposals, tasks } = await getCollections();
  const proposal = await proposals.findOne({ _id: proposalId, client_email: req.user.email, status: "pending" });
  if (!proposal) throw new HttpError(404, "Pending proposal not found");
  const task = await tasks.findOne({ _id: proposal.task_id, client_email: req.user.email, status: "open" });
  if (!task) throw new HttpError(409, "Task is no longer available for payment");
  if (await proposals.findOne({ task_id: task._id, status: { $in: ["Accepted", "Completed"] } })) throw new HttpError(409, "This task already has an accepted proposal");
  const session = await requireStripe().checkout.sessions.create({
    mode: "payment", customer_email: req.user.email,
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(proposal.proposed_budget * 100), product_data: { name: task.title } } }],
    metadata: { taskId: task._id.toString(), proposalId: proposal._id.toString(), freelancerEmail: proposal.freelancer_email },
    success_url: `${env.primaryClientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.primaryClientUrl}/dashboard/client/proposals?payment=cancelled`,
  }); res.status(201).json({ url: session.url });
}));
router.post("/payments/confirm-session", authenticate, allowRoles("client"), asyncHandler(async (req, res) => {
  const sessionId = String(req.body.sessionId || ""); if (!sessionId.startsWith("cs_")) throw new HttpError(400, "Invalid checkout session");
  const session = await requireStripe().checkout.sessions.retrieve(sessionId, { expand: ["line_items"] });
  if (session.payment_status !== "paid" || session.customer_details?.email?.toLowerCase() !== req.user.email) throw new HttpError(409, "Payment is not complete for this account");
  const taskId = objectId(session.metadata?.taskId, "taskId"); const proposalId = objectId(session.metadata?.proposalId, "proposalId");
  const { proposals, tasks, payments } = await getCollections();
  const proposal = await proposals.findOne({ _id: proposalId, task_id: taskId, client_email: req.user.email });
  if (!proposal) throw new HttpError(404, "Proposal not found for this payment");
  await payments.updateOne({ transaction_id: session.payment_intent || session.id }, { $setOnInsert: {
    client_email: req.user.email, freelancer_email: proposal.freelancer_email, task_id: taskId, amount: session.amount_total / 100,
    transaction_id: session.payment_intent || session.id, payment_status: "paid", paid_at: new Date(),
  } }, { upsert: true });
  await Promise.all([
    proposals.updateOne({ _id: proposalId, status: "pending" }, { $set: { status: "Accepted" } }),
    proposals.updateMany({ task_id: taskId, _id: { $ne: proposalId }, status: "pending" }, { $set: { status: "Rejected" } }),
    tasks.updateOne({ _id: taskId, status: "open" }, { $set: { status: "In Progress" } }),
  ]);
  res.json({ taskTitle: proposal.task_title, freelancerName: proposal.freelancer_name, amount: session.amount_total / 100 });
}));
router.get("/payments", authenticate, asyncHandler(async (req, res) => {
  const query = req.user.role === "admin" ? {} : req.user.role === "client" ? { client_email: req.user.email } : { freelancer_email: req.user.email };
  const { payments } = await getCollections(); res.json((await payments.find(query).sort({ paid_at: -1 }).toArray()).map(serialize.payment));
}));
module.exports = router;
