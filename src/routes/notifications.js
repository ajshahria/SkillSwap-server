const express = require("express");
const { getCollections } = require("../database");
const { authenticate } = require("../auth");
const { asyncHandler } = require("../http");
const serialize = require("../serializers");
const router = express.Router();
router.get("/notifications", authenticate, asyncHandler(async (req, res) => {
  const { events } = await getCollections(); const recipient_id = req.user._id;
  const [rows, unread] = await Promise.all([
    events.find({ recipient_id }).sort({ created_at: -1 }).limit(20).toArray(),
    events.countDocuments({ recipient_id, read_at: null }),
  ]);
  res.json({ unread, items: rows.map(serialize.event) });
}));
router.patch("/notifications/read", authenticate, asyncHandler(async (req, res) => {
  const { events } = await getCollections();
  await events.updateMany({ recipient_id: req.user._id, read_at: null }, { $set: { read_at: new Date() } });
  res.json({ success: true });
}));
module.exports = router;
