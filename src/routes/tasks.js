const express = require("express");
const { getCollections } = require("../database");
const { authenticate, allowRoles } = require("../auth");
const { HttpError, asyncHandler } = require("../http");
const { objectId, validateTask, categories, safeUrl } = require("../validation");
const serialize = require("../serializers");
const router = express.Router();
router.get("/tasks", asyncHandler(async (req, res) => {
  const query = {};
  if (req.query.clientEmail) query.client_email = req.query.clientEmail.toLowerCase();
  if (req.query.category && categories.includes(req.query.category)) query.category = req.query.category;
  if (req.query.status) query.status = req.query.status;
  if (req.query.budget) {
    const [minimum, maximum] = String(req.query.budget).split("-").map(Number);
    if (Number.isFinite(minimum) && Number.isFinite(maximum)) query.budget = { $gte: minimum, $lte: maximum };
  }
  if (req.query.search) query.title = { $regex: String(req.query.search).slice(0, 100), $options: "i" };
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(9, Math.max(1, Number.parseInt(req.query.limit || req.query.perPage, 10) || 9));
  const { tasks } = await getCollections();
  const [rows, total] = await Promise.all([tasks.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(), tasks.countDocuments(query)]);
  res.json({ tasks: rows.map(serialize.task), total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
}));
router.get("/tasks/currentTask/:id", asyncHandler(async (req, res) => {
  const { tasks } = await getCollections(); const row = await tasks.findOne({ _id: objectId(req.params.id) });
  if (!row) throw new HttpError(404, "Task not found"); res.json(serialize.task(row));
}));
router.get("/tasks/client/:clientId", authenticate, asyncHandler(async (req, res) => {
  const clientId = objectId(req.params.clientId, "clientId");
  if (req.user.role !== "admin" && !req.user._id.equals(clientId)) throw new HttpError(403, "Forbidden");
  const { tasks } = await getCollections(); res.json((await tasks.find({ client_id: clientId }).sort({ createdAt: -1 }).toArray()).map(serialize.task));
}));
router.post("/tasks", authenticate, allowRoles("client"), asyncHandler(async (req, res) => {
  const { tasks } = await getCollections();
  const result = await tasks.insertOne({ ...validateTask(req.body), client_id: req.user._id, client_email: req.user.email, client_name: req.user.name, status: "open", deliverable_url: "", createdAt: new Date() });
  res.status(201).json({ insertedId: result.insertedId.toString() });
}));
router.patch("/tasks/:id", authenticate, allowRoles("client"), asyncHandler(async (req, res) => {
  const { tasks } = await getCollections();
  const result = await tasks.updateOne({ _id: objectId(req.params.id), client_email: req.user.email, status: "open" }, { $set: validateTask(req.body) });
  if (!result.matchedCount) throw new HttpError(409, "Only your open tasks can be edited"); res.json({ success: true });
}));
router.patch("/tasks/:id/deliver", authenticate, allowRoles("freelancer"), asyncHandler(async (req, res) => {
  const taskId = objectId(req.params.id); const deliverable = safeUrl(req.body.deliverable_url, "deliverable_url");
  const { tasks, proposals } = await getCollections();
  const accepted = await proposals.findOne({ task_id: taskId, freelancer_email: req.user.email, status: "Accepted" });
  if (!accepted) throw new HttpError(403, "No accepted proposal found for this task");
  await Promise.all([
    tasks.updateOne({ _id: taskId, status: "In Progress" }, { $set: { status: "Completed", deliverable_url: deliverable, completedAt: new Date() } }),
    proposals.updateOne({ _id: accepted._id }, { $set: { status: "Completed", deliverable_url: deliverable, completion_date: new Date() } }),
  ]); res.json({ success: true });
}));
router.delete("/tasks/:id", authenticate, asyncHandler(async (req, res) => {
  const taskId = objectId(req.params.id); const { tasks, proposals } = await getCollections(); const task = await tasks.findOne({ _id: taskId });
  if (!task) throw new HttpError(404, "Task not found");
  if (req.user.role !== "admin" && task.client_email !== req.user.email) throw new HttpError(403, "Forbidden");
  if (req.user.role !== "admin" && await proposals.findOne({ task_id: taskId, status: { $in: ["Accepted", "Completed"] } })) throw new HttpError(409, "A task with an approved proposal cannot be deleted");
  await Promise.all([tasks.deleteOne({ _id: taskId }), proposals.deleteMany({ task_id: taskId, status: "pending" })]); res.json({ success: true });
}));
module.exports = router;
