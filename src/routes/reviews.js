const express = require("express");
const { getCollections } = require("../database");
const { authenticate, allowRoles } = require("../auth");
const { HttpError, asyncHandler } = require("../http");
const { objectId, email, text } = require("../validation");
const router = express.Router();
router.get("/reviews", asyncHandler(async (req, res) => {
  const query = {}; if (req.query.revieweeEmail) query.reviewee_email = req.query.revieweeEmail.toLowerCase();
  const { reviews } = await getCollections();
  const rows = await reviews.find(query).sort({ created_at: -1 }).toArray();
  res.json(rows.map((review) => ({ ...review, reviewerEmail: review.reviewer_email, revieweeEmail: review.reviewee_email, createdAt: review.created_at })));
}));
router.post("/reviews", authenticate, allowRoles("client"), asyncHandler(async (req, res) => {
  const taskId = objectId(req.body.taskId || req.body.task_id, "taskId"); const reviewee = email(req.body.revieweeEmail || req.body.reviewee_email, "reviewee_email");
  const rating = Number(req.body.rating); if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, "rating must be an integer from 1 to 5");
  const { tasks, proposals, reviews, users } = await getCollections();
  const task = await tasks.findOne({ _id: taskId, client_email: req.user.email, status: "Completed" });
  const proposal = await proposals.findOne({ task_id: taskId, freelancer_email: reviewee, status: "Completed" });
  if (!task || !proposal) throw new HttpError(403, "Only the completed task client may review its freelancer");
  await reviews.insertOne({ task_id: taskId, reviewer_email: req.user.email, reviewee_email: reviewee, rating, comment: text(req.body.comment, "comment", { min: 5, max: 500 }), created_at: new Date() });
  const summary = await reviews.aggregate([{ $match: { reviewee_email: reviewee } }, { $group: { _id: null, rating: { $avg: "$rating" }, count: { $sum: 1 } } }]).toArray();
  await users.updateOne({ email: reviewee }, { $set: { rating: summary[0]?.rating || rating, reviewCount: summary[0]?.count || 1 } }); res.status(201).json({ success: true });
}));
module.exports = router;
