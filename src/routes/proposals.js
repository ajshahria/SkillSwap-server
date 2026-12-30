const express = require("express");
const { getCollections } = require("../database");
const { authenticate, allowRoles } = require("../auth");
const { HttpError, asyncHandler } = require("../http");
const { objectId, positiveNumber, text, proposalStatuses } = require("../validation");
const { planFor, startOfMonth } = require("../plans");
const { recordEvent } = require("../services/events");
const serialize = require("../serializers");
const router = express.Router();
router.get("/proposals", authenticate, asyncHandler(async (req, res) => {
  const query = req.user.role === "freelancer" ? { freelancer_email: req.user.email } : req.user.role === "client" ? { client_email: req.user.email } : req.user.role === "admin" ? {} : null;
  if (!query || (req.user.role === "admin" && req.user.isDemo)) throw new HttpError(403, "Forbidden");
  if (req.query.taskId) query.task_id = objectId(req.query.taskId, "taskId");
  if (proposalStatuses.includes(req.query.status)) query.status = req.query.status;
  const { proposals } = await getCollections(); res.json((await proposals.find(query).sort({ submitted_at: -1 }).toArray()).map(serialize.proposal));
}));
router.post("/proposals", authenticate, allowRoles("freelancer"), asyncHandler(async (req, res) => {
  const taskId = objectId(req.body.taskId || req.body.task_id, "taskId"); const { tasks, proposals, events } = await getCollections();
  const task = await tasks.findOne({ _id: taskId, status: "open" }); if (!task) throw new HttpError(404, "Open task not found");
  if (new Date(task.deadline) < new Date()) throw new HttpError(409, "The deadline for this task has passed");
  if (task.client_email === req.user.email) throw new HttpError(409, "You cannot propose on your own task");
  const plan = planFor(req.user);
  const used = await proposals.countDocuments({ freelancer_email: req.user.email, submitted_at: { $gte: startOfMonth() } });
  if (used >= plan.proposalLimit) throw new HttpError(403, `Your ${plan.name} plan allows ${plan.proposalLimit} proposals a month`, { code: "PROPOSAL_LIMIT" });
  const result = await proposals.insertOne({
    task_id: taskId, task_title: task.title, client_id: task.client_id, client_email: task.client_email, client_name: task.client_name,
    freelancer_id: req.user._id, freelancer_email: req.user.email, freelancer_name: req.user.name,
    proposed_budget: positiveNumber(req.body.proposedBudget || req.body.proposed_budget, "proposed_budget"),
    estimated_days: positiveNumber(req.body.estimatedDays || req.body.estimated_days, "estimated_days"),
    cover_note: text(req.body.coverNote || req.body.cover_note, "cover_note", { min: 20, max: 500 }), status: "pending", submitted_at: new Date(),
  });
  await recordEvent(events, { type: "proposal_received", task, actor: req.user, recipientId: task.client_id, audience: "private" });
  res.status(201).json({ insertedId: result.insertedId.toString() });
}));
router.patch("/proposals/:id/reject", authenticate, allowRoles("client"), asyncHandler(async (req, res) => {
  const { proposals, events } = await getCollections();
  const proposal = await proposals.findOneAndUpdate({ _id: objectId(req.params.id), client_email: req.user.email, status: "pending" }, { $set: { status: "Rejected" } });
  if (!proposal) throw new HttpError(409, "Pending proposal not found");
  const task = { _id: proposal.task_id, title: proposal.task_title };
  await recordEvent(events, { type: "proposal_declined", task, actor: req.user, recipientId: proposal.freelancer_id, audience: "private" });
  res.json({ success: true });
}));
module.exports = router;
