const express = require("express");
const { getCollections } = require("../database");
const { asyncHandler } = require("../http");
const router = express.Router();
router.get("/stats", asyncHandler(async (_req, res) => {
  const { users, tasks, payments } = await getCollections();
  const [totalUsers, totalFreelancers, totalTasks, activeTasks, openTasks, completedTasks, payout] = await Promise.all([
    users.countDocuments({ isBlocked: { $ne: true } }), users.countDocuments({ role: "freelancer", isBlocked: { $ne: true } }),
    tasks.countDocuments(), tasks.countDocuments({ status: "In Progress" }), tasks.countDocuments({ status: "open" }), tasks.countDocuments({ status: "Completed" }),
    payments.aggregate([{ $match: { payment_status: "paid" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]).toArray(),
  ]); res.json({ totalUsers, totalFreelancers, totalTasks, activeTasks, openTasks, completedTasks, totalPayout: payout[0]?.total || 0 });
}));
module.exports = router;
