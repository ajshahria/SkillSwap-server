const express = require("express");
const { getCollections } = require("../database");
const { authenticate, allowRoles } = require("../auth");
const { HttpError, asyncHandler } = require("../http");
const { objectId, validateTask, categories, taskStatuses, escapeRegex } = require("../validation");
const { matchTask } = require("../matching");
const serialize = require("../serializers");
const router = express.Router();
const sorts = { newest: { createdAt: -1 }, budget: { budget: -1, createdAt: -1 }, deadline: { deadline: 1 } };
router.get("/tasks", asyncHandler(async (req, res) => {
  const query = {};
  if (categories.includes(req.query.category)) query.category = req.query.category;
  if (taskStatuses.includes(req.query.status)) query.status = req.query.status;
  if (query.status === "open") query.deadline = { $gte: new Date() };
  if (req.query.budget) {
    const [minimum, maximum] = String(req.query.budget).split("-").map(Number);
    if (Number.isFinite(minimum) && Number.isFinite(maximum)) query.budget = { $gte: minimum, $lte: maximum };
  }
  if (req.query.search) {
    const search = { $regex: escapeRegex(String(req.query.search).slice(0, 100)), $options: "i" };
    query.$or = [{ title: search }, { description: search }, { skills: search }];
  }
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || req.query.perPage, 10) || 9));
  const sort = Object.hasOwn(sorts, req.query.sort) ? sorts[req.query.sort] : sorts.newest;
  const { tasks } = await getCollections();
  const [rows, total] = await Promise.all([tasks.find(query).sort(sort).skip((page - 1) * limit).limit(limit).toArray(), tasks.countDocuments(query)]);
  res.json({ tasks: rows.map(serialize.publicTask), total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
}));
// Scores the newest 200 open tasks in memory. That is plenty at this size; a much larger
// marketplace would precompute matches or move this into a search index.
router.get("/tasks/recommended", authenticate, allowRoles("freelancer"), asyncHandler(async (req, res) => {
  const { tasks, proposals } = await getCollections();
  const applied = await proposals.find({ freelancer_email: req.user.email }, { projection: { task_id: 1 } }).toArray();
  const rows = await tasks.find({ status: "open", deadline: { $gte: new Date() }, _id: { $nin: applied.map((row) => row.task_id) } }).sort({ createdAt: -1 }).limit(200).toArray();
  const matches = rows.map((row) => ({ ...serialize.publicTask(row), match: matchTask(row, req.user.skills) }))
    .filter((row) => row.match.score > 0).sort((a, b) => b.match.score - a.match.score).slice(0, 6);
  res.json({ hasSkills: Boolean(req.user.skills?.length), tasks: matches });
}));
router.get("/tasks/currentTask/:id", asyncHandler(async (req, res) => {
  const { tasks } = await getCollections(); const row = await tasks.findOne({ _id: objectId(req.params.id) });
  if (!row) throw new HttpError(404, "Task not found"); res.json(serialize.publicTask(row));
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
router.delete("/tasks/:id", authenticate, asyncHandler(async (req, res) => {
  const taskId = objectId(req.params.id); const { tasks, proposals } = await getCollections(); const task = await tasks.findOne({ _id: taskId });
  if (!task) throw new HttpError(404, "Task not found");
  if (req.user.role !== "admin" && task.client_email !== req.user.email) throw new HttpError(403, "Forbidden");
  // Applies to admins too: deleting a funded task would orphan the payment.
  const result = await tasks.deleteOne({ _id: taskId, status: "open" });
  if (!result.deletedCount) throw new HttpError(409, "A task with an approved proposal cannot be deleted");
  await proposals.deleteMany({ task_id: taskId }); res.json({ success: true });
}));
module.exports = router;
