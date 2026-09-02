const express = require("express");
const { getCollections } = require("../database");
const { authenticate, allowRoles } = require("../auth");
const { HttpError, asyncHandler } = require("../http");
const { objectId, positiveNumber, text } = require("../validation");
const serialize = require("../serializers");
const router = express.Router();
router.get("/proposals", authenticate, asyncHandler(async (req, res) => {
  const query = req.user.role === "freelancer" ? { freelancer_email: req.user.email } : req.user.role === "client" ? { client_email: req.user.email } : req.user.role === "admin" ? {} : null;
  if (!query) throw new HttpError(403, "Forbidden");
  if (req.query.taskId) query.task_id = objectId(req.query.taskId, "taskId"); if (req.query.status) query.status = req.query.status;
  const { proposals } = await getCollections(); res.json((await proposals.find(query).sort({ submitted_at: -1 }).toArray()).map(serialize.proposal));
}));
router.post("/proposals", authenticate, allowRoles("freelancer"), asyncHandler(async (req, res) => {
  const taskId = objectId(req.body.taskId || req.body.task_id, "taskId"); const { tasks, proposals } = await getCollections();
  const task = await tasks.findOne({ _id: taskId, status: "open" }); if (!task) throw new HttpError(404, "Open task not found");
  if (task.client_email === req.user.email) throw new HttpError(409, "You cannot propose on your own task");
  const result = await proposals.insertOne({
    task_id: taskId, task_title: task.title, client_id: task.client_id, client_email: task.client_email, client_name: task.client_name,
    freelancer_id: req.user._id, freelancer_email: req.user.email, freelancer_name: req.user.name,
    proposed_budget: positiveNumber(req.body.proposedBudget || req.body.proposed_budget, "proposed_budget"),
    estimated_days: positiveNumber(req.body.estimatedDays || req.body.estimated_days, "estimated_days"),
    cover_note: text(req.body.coverNote || req.body.cover_note, "cover_note", { min: 20, max: 500 }), status: "pending", submitted_at: new Date(),
  }); res.status(201).json({ insertedId: result.insertedId.toString() });
}));
router.patch("/proposals/:id/reject", authenticate, allowRoles("client"), asyncHandler(async (req, res) => {
  const { proposals } = await getCollections();
  const result = await proposals.updateOne({ _id: objectId(req.params.id), client_email: req.user.email, status: "pending" }, { $set: { status: "Rejected" } });
  if (!result.matchedCount) throw new HttpError(409, "Pending proposal not found"); res.json({ success: true });
}));
module.exports = router;
