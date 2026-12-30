const express = require("express");
const { getCollections } = require("../database");
const { authenticate, allowRoles } = require("../auth");
const { HttpError, asyncHandler } = require("../http");
const { objectId, text, positiveNumber, safeUrl, skillList } = require("../validation");
const { publicFreelancer, maskEmail } = require("../serializers");
const router = express.Router();
router.get("/freelancers", asyncHandler(async (_req, res) => {
  const { users } = await getCollections();
  const rows = await users.find({ role: "freelancer", isBlocked: { $ne: true } }).sort({ rating: -1, completedJobs: -1 }).limit(100).toArray();
  res.json(rows.map(publicFreelancer));
}));
router.get("/freelancers/:id", asyncHandler(async (req, res) => {
  const { users } = await getCollections();
  const user = await users.findOne({ _id: objectId(req.params.id), role: "freelancer", isBlocked: { $ne: true } });
  if (!user) throw new HttpError(404, "Freelancer not found");
  res.json(publicFreelancer(user));
}));
router.get("/users", authenticate, allowRoles("admin"), asyncHandler(async (req, res) => {
  const { users } = await getCollections();
  const rows = await users.find({}, { projection: { emailVerified: 0, stripe_subscription_id: 0, ended_subscriptions: 0 } }).sort({ createdAt: -1 }).toArray();
  res.json(req.user.isDemo ? rows.map((user) => ({ ...user, email: maskEmail(user.email) })) : rows);
}));
router.get("/users/me", authenticate, (req, res) => res.json(req.user));
router.patch("/users/:id", authenticate, asyncHandler(async (req, res) => {
  const targetId = objectId(req.params.id);
  if (req.user.role !== "admin" && !req.user._id.equals(targetId)) throw new HttpError(403, "You can only edit your own profile");
  if (req.user.isDemo) throw new HttpError(403, "Demo profiles cannot be edited");
  const update = {};
  if (req.body.name !== undefined) update.name = text(req.body.name, "name", { min: 2, max: 80 });
  if (req.body.image !== undefined) update.image = safeUrl(req.body.image, "image", true);
  if (req.body.title !== undefined) update.title = text(req.body.title, "title", { max: 100, optional: true }) || "";
  if (req.body.bio !== undefined) update.bio = text(req.body.bio, "bio", { max: 1000, optional: true }) || "";
  if (req.body.hourlyRate !== undefined) update.hourlyRate = positiveNumber(req.body.hourlyRate, "hourlyRate");
  if (req.body.skills !== undefined) update.skills = skillList(req.body.skills);
  if (!Object.keys(update).length) throw new HttpError(400, "Nothing to update");
  const { users } = await getCollections(); await users.updateOne({ _id: targetId }, { $set: update }); res.json({ success: true });
}));
router.patch("/users/:id/block", authenticate, allowRoles("admin"), asyncHandler(async (req, res) => {
  if (typeof req.body.isBlocked !== "boolean") throw new HttpError(400, "isBlocked must be boolean");
  const { users } = await getCollections();
  const result = await users.updateOne({ _id: objectId(req.params.id), role: { $ne: "admin" } }, { $set: { isBlocked: req.body.isBlocked } });
  if (!result.matchedCount) throw new HttpError(404, "User not found or cannot be blocked"); res.json({ success: true });
}));
module.exports = router;
