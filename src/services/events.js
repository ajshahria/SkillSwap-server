// One append-only collection backs three features: a project's timeline (by task_id),
// its messages (type "message"), and each user's notifications (by recipient_id).
function buildEvent({ type, task, actor, recipientId, body = "", audience = "project" }) {
  return {
    type, audience, body,
    task_id: task._id, task_title: task.title,
    actor_id: actor?._id || null, actor_name: actor?.name || "SkillSwap",
    recipient_id: recipientId || null, read_at: null, created_at: new Date(),
  };
}
const recordEvent = (events, details, options) => events.insertOne(buildEvent(details), options);
module.exports = { buildEvent, recordEvent };
