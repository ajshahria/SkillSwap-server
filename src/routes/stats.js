const express = require("express");
const { getCollections } = require("../database");
const { asyncHandler } = require("../http");
const serialize = require("../serializers");
const router = express.Router();
router.get("/stats", asyncHandler(async (_req, res) => {
  const { users, tasks, payments, reviews } = await getCollections();
  const sum = (match) => payments.aggregate([{ $match: { payment_status: "paid", ...match } }, { $group: { _id: null, total: { $sum: "$amount" } } }]).toArray().then(([row]) => row?.total || 0);
  const [totalUsers, totalFreelancers, totalTasks, activeTasks, openTasks, completedTasks, totalPayout, heldFunds, latestReviews] = await Promise.all([
    users.countDocuments({ isBlocked: { $ne: true } }), users.countDocuments({ role: "freelancer", isBlocked: { $ne: true } }),
    tasks.countDocuments(), tasks.countDocuments({ status: { $in: ["In Progress", "Submitted"] } }),
    tasks.countDocuments({ status: "open", deadline: { $gte: new Date() } }), tasks.countDocuments({ status: "Completed" }),
    sum({ escrow_status: { $ne: "held" } }), sum({ escrow_status: "held" }),
    reviews.find({ rating: { $gte: 4 } }).sort({ created_at: -1 }).limit(3).toArray(),
  ]);
  res.json({ totalUsers, totalFreelancers, totalTasks, activeTasks, openTasks, completedTasks, totalPayout, heldFunds, latestReviews: latestReviews.map(serialize.review) });
}));
module.exports = router;
