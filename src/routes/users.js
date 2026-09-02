const express = require("express");
const { getCollections } = require("../database");
const { authenticate, allowRoles } = require("../auth");
const { HttpError, asyncHandler } = require("../http");
const { objectId, text, positiveNumber, safeUrl } = require("../validation");
const router = express.Router();
router.get("/users/login-status/:email", asyncHandler(async (req, res) => {
  const { users } = await getCollections();
  const user = await users.findOne({ email: req.params.email.toLowerCase() }, { projection: { _id: 0, isBlocked: 1 } });
  res.json({ exists: Boolean(user), isBlocked: Boolean(user?.isBlocked) });
}));
router.get("/freelancers", asyncHandler(async (_req, res) => {
  const { users } = await getCollections();
  res.json(await users.find({ role: "freelancer", isBlocked: { $ne: true } }, { projection: { emailVerified: 0 } }).sort({ rating: -1, completedJobs: -1 }).toArray());
}));
router.get("/freelancers/:email", asyncHandler(async (req, res) => {
  const { users } = await getCollections();
  const user = await users.findOne({ email: req.params.email.toLowerCase(), role: "freelancer", isBlocked: { $ne: true } }, { projection: { emailVerified: 0 } });
  if (!user) throw new HttpError(404, "Freelancer not found");
  res.json(user);
}));
router.get("/users", authenticate, allowRoles("admin"), asyncHandler(async (_req, res) => {
  const { users } = await getCollections();
  res.json(await users.find({}, { projection: { emailVerified: 0 } }).sort({ createdAt: -1 }).toArray());
}));
router.get("/users/me", authenticate, (req, res) => res.json(req.user));
router.patch("/users/:id", authenticate, asyncHandler(async (req, res) => {
  const targetId = objectId(req.params.id);
  if (req.user.role !== "admin" && !req.user._id.equals(targetId)) throw new HttpError(403, "You can only edit your own profile");
  const update = {};
  if (req.body.name !== undefined) update.name = text(req.body.name, "name", { min: 2, max: 80 });
  if (req.body.image !== undefined) update.image = safeUrl(req.body.image, "image", true);
  if (req.body.title !== undefined) update.title = text(req.body.title, "title", { max: 100, optional: true }) || "";
  if (req.body.bio !== undefined) update.bio = text(req.body.bio, "bio", { max: 1000, optional: true }) || "";
  if (req.body.hourlyRate !== undefined) update.hourlyRate = positiveNumber(req.body.hourlyRate, "hourlyRate");
  if (req.body.skills !== undefined) {
    if (!Array.isArray(req.body.skills) || req.body.skills.length > 20) throw new HttpError(400, "skills must be an array of at most 20 items");
    update.skills = req.body.skills.map((skill) => text(skill, "skill", { max: 40 }));
  }
  const { users } = await getCollections(); await users.updateOne({ _id: targetId }, { $set: update }); res.json({ success: true });
}));
router.patch("/users/:id/block", authenticate, allowRoles("admin"), asyncHandler(async (req, res) => {
  if (typeof req.body.isBlocked !== "boolean") throw new HttpError(400, "isBlocked must be boolean");
  const { users } = await getCollections();
  const result = await users.updateOne({ _id: objectId(req.params.id), role: { $ne: "admin" } }, { $set: { isBlocked: req.body.isBlocked } });
  if (!result.matchedCount) throw new HttpError(404, "User not found or cannot be blocked"); res.json({ success: true });
}));
module.exports = router;
