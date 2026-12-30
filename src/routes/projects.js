const express = require("express");
const { client, getCollections } = require("../database");
const { authenticate, allowRoles } = require("../auth");
const { HttpError, asyncHandler } = require("../http");
const { objectId, safeUrl, text } = require("../validation");
const { recordEvent } = require("../services/events");
const serialize = require("../serializers");
const router = express.Router();

// Loads a project only for the two people working on it. Admins can read but not take part.
const loadProject = asyncHandler(async (req, _res, next) => {
  const { tasks, proposals } = await getCollections();
  const task = await tasks.findOne({ _id: objectId(req.params.id) });
  const proposal = task && await proposals.findOne({ task_id: task._id, status: { $in: ["Accepted", "Completed"] } });
  if (!proposal) throw new HttpError(404, "Project not found");
  const isClient = task.client_email === req.user.email;
  const isFreelancer = proposal.freelancer_email === req.user.email;
  if (!isClient && !isFreelancer && !(req.user.role === "admin" && req.method === "GET")) throw new HttpError(404, "Project not found");
  req.project = { task, proposal, otherPartyId: isClient ? proposal.freelancer_id : task.client_id };
  next();
});

async function transition(req, { from, to, type, body, taskFields = {}, extra }) {
  const collections = await getCollections(); const { task, otherPartyId } = req.project;
  await client.withSession((dbSession) => dbSession.withTransaction(async () => {
    const options = { session: dbSession };
    // Filtering on the current status makes a double click or a stale tab a clean 409.
    const result = await collections.tasks.updateOne({ _id: task._id, status: from }, { $set: { status: to, ...taskFields } }, options);
    if (!result.matchedCount) throw new HttpError(409, `This needs a project that is "${from}"`);
    await extra?.(collections, options);
    await recordEvent(collections.events, { type, task, actor: req.user, recipientId: otherPartyId, body }, options);
  }));
}

router.get("/projects/:id", authenticate, loadProject, asyncHandler(async (req, res) => {
  const { events, payments, reviews } = await getCollections(); const { task, proposal } = req.project;
  const [timeline, payment, review] = await Promise.all([
    events.find({ task_id: task._id, audience: "project" }).sort({ created_at: 1 }).toArray(),
    payments.findOne({ task_id: task._id, payment_status: "paid" }), reviews.findOne({ task_id: task._id }),
  ]);
  res.json({
    task: { ...serialize.publicTask(task), deliverableUrl: task.deliverable_url || "" },
    freelancer: { _id: proposal.freelancer_id.toString(), name: proposal.freelancer_name },
    amount: proposal.proposed_budget, escrowStatus: serialize.payment(payment)?.escrowStatus || null,
    timeline: timeline.map(serialize.event), review: serialize.review(review),
  });
}));
router.post("/projects/:id/messages", authenticate, loadProject, asyncHandler(async (req, res) => {
  const { events } = await getCollections();
  const body = text(req.body.body, "message", { max: 1000 });
  await recordEvent(events, { type: "message", task: req.project.task, actor: req.user, recipientId: req.project.otherPartyId, body });
  res.status(201).json({ success: true });
}));
router.patch("/projects/:id/deliver", authenticate, allowRoles("freelancer"), loadProject, asyncHandler(async (req, res) => {
  const url = safeUrl(req.body.deliverable_url, "deliverable_url");
  await transition(req, {
    from: "In Progress", to: "Submitted", type: "delivered", body: url, taskFields: { deliverable_url: url, submittedAt: new Date() },
    extra: ({ proposals }, options) => proposals.updateOne({ _id: req.project.proposal._id }, { $set: { deliverable_url: url } }, options),
  }); res.json({ success: true });
}));
router.patch("/projects/:id/request-changes", authenticate, allowRoles("client"), loadProject, asyncHandler(async (req, res) => {
  const body = text(req.body.message, "message", { min: 10, max: 1000 });
  await transition(req, { from: "Submitted", to: "In Progress", type: "changes_requested", body }); res.json({ success: true });
}));
router.patch("/projects/:id/approve", authenticate, allowRoles("client"), loadProject, asyncHandler(async (req, res) => {
  const completedAt = new Date(); const { task, proposal } = req.project;
  await transition(req, {
    from: "Submitted", to: "Completed", type: "approved", taskFields: { completedAt },
    extra: async ({ proposals, payments, users }, options) => {
      await proposals.updateOne({ _id: proposal._id }, { $set: { status: "Completed", completion_date: completedAt } }, options);
      await payments.updateOne({ task_id: task._id, payment_status: "paid" }, { $set: { escrow_status: "released", released_at: completedAt } }, options);
      await users.updateOne({ _id: proposal.freelancer_id }, { $inc: { completedJobs: 1 } }, options);
    },
  }); res.json({ success: true });
}));
module.exports = router;
