const { client, getCollections } = require("../database");
const { requireStripe } = require("../stripe");
const { HttpError } = require("../http");
const { objectId } = require("../validation");
const { plans } = require("../plans");
const { buildEvent } = require("./events");

const paymentKey = (session) => session.payment_intent || session.id;

async function refund(payment) {
  const { payments } = await getCollections();
  await requireStripe().refunds.create(
    { payment_intent: payment.transaction_id },
    { idempotencyKey: `refund_${payment.transaction_id}` },
  );
  await payments.updateOne({ _id: payment._id }, { $set: { payment_status: "refunded", escrow_status: "refunded", refunded_at: new Date() } });
}

// The webhook and the success page both call this, in either order and possibly at the same
// time. The transaction plus the unique transaction_id index means the first caller does the
// work and every later caller gets the stored result.
async function fulfillTaskPayment(session) {
  const { tasks, proposals, payments, users, events } = await getCollections();
  const taskId = objectId(session.metadata?.taskId, "taskId");
  const proposalId = objectId(session.metadata?.proposalId, "proposalId");
  const transactionId = paymentKey(session);
  const proposal = await proposals.findOne({ _id: proposalId, task_id: taskId });
  if (!proposal) throw new HttpError(404, "Proposal not found for this payment");

  let payment = await payments.findOne({ transaction_id: transactionId });
  if (!payment) {
    try {
      await client.withSession((dbSession) => dbSession.withTransaction(async () => {
        const options = { session: dbSession };
        const current = await proposals.findOne({ _id: proposalId, status: "pending" }, options);
        const task = current && await tasks.findOneAndUpdate(
          { _id: taskId, status: "open" },
          { $set: { status: "In Progress", accepted_proposal_id: proposalId, freelancer_id: proposal.freelancer_id } },
          { ...options, returnDocument: "after" },
        );
        await payments.insertOne({
          client_email: proposal.client_email, freelancer_email: proposal.freelancer_email, task_id: taskId, proposal_id: proposalId,
          task_title: proposal.task_title, amount: session.amount_total / 100, transaction_id: transactionId, paid_at: new Date(),
          payment_status: task ? "paid" : "refund_due", escrow_status: task ? "held" : "refund_due",
        }, options);
        if (!task) return;
        await proposals.updateOne({ _id: proposalId }, { $set: { status: "Accepted" } }, options);
        const declined = await proposals.find({ task_id: taskId, status: "pending" }, options).toArray();
        await proposals.updateMany({ task_id: taskId, status: "pending" }, { $set: { status: "Rejected" } }, options);
        const actor = await users.findOne({ _id: proposal.client_id }, options);
        await events.insertMany([
          buildEvent({ type: "hired", task, actor, recipientId: proposal.freelancer_id }),
          ...declined.map((row) => buildEvent({ type: "proposal_declined", task, actor, recipientId: row.freelancer_id, audience: "private" })),
        ], options);
      }));
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    payment = await payments.findOne({ transaction_id: transactionId });
  }
  // The task was already taken when this money arrived. If the refund call fails the row stays
  // refund_due, the webhook returns an error, and Stripe's retry brings us back here.
  if (payment.payment_status === "refund_due") {
    await refund(payment);
    payment.payment_status = "refunded";
  }
  return {
    status: payment.payment_status, taskId: taskId.toString(),
    taskTitle: proposal.task_title, freelancerName: proposal.freelancer_name, amount: payment.amount,
  };
}

async function fulfillSubscription(session) {
  const { users } = await getCollections();
  const plan = plans[session.metadata?.planId];
  if (!plan) throw new HttpError(400, "Unknown plan");
  const _id = objectId(session.metadata?.userId, "userId");
  const result = await users.updateOne(
    { _id, ended_subscriptions: { $ne: session.subscription } },
    { $set: { plan: plan.id, stripe_subscription_id: session.subscription } },
  );
  // A late replay must not bring back a subscription that has since been cancelled.
  if (!result.matchedCount && !await users.findOne({ _id })) throw new HttpError(404, "Subscriber not found");
  return { status: "paid", planId: plan.id, planName: plan.name };
}

async function endSubscription(subscriptionId) {
  const { users } = await getCollections();
  await users.updateOne(
    { stripe_subscription_id: subscriptionId },
    { $set: { plan: "freelancer_basic" }, $unset: { stripe_subscription_id: "" }, $addToSet: { ended_subscriptions: subscriptionId } },
  );
}

async function fulfillCheckout(session) {
  if (session.payment_status !== "paid") return { status: session.payment_status };
  return session.metadata?.kind === "subscription" ? fulfillSubscription(session) : fulfillTaskPayment(session);
}
module.exports = { fulfillCheckout, endSubscription };
