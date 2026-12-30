const id = (value) => value?.toString?.() || value;
function task(d) { return d && { ...d, _id: id(d._id), clientId: id(d.client_id), clientEmail: d.client_email, clientName: d.client_name }; }
// Anonymous visitors must not see contact details, or work somebody else paid for.
function publicTask(d) {
  return d && {
    _id: id(d._id), title: d.title, category: d.category, description: d.description, skills: d.skills || [],
    budget: d.budget, deadline: d.deadline, status: d.status, createdAt: d.createdAt, completedAt: d.completedAt,
    clientId: id(d.client_id), clientName: d.client_name, isExpired: d.status === "open" && new Date(d.deadline) < new Date(),
  };
}
function publicFreelancer(d) {
  return d && {
    _id: id(d._id), name: d.name, image: d.image, title: d.title, bio: d.bio, skills: d.skills || [], hourlyRate: d.hourlyRate,
    rating: d.rating, reviewCount: d.reviewCount || 0, completedJobs: d.completedJobs || 0, plan: d.plan, createdAt: d.createdAt,
  };
}
function proposal(d) { return d && { ...d, _id: id(d._id), taskId: id(d.task_id), taskTitle: d.task_title, clientId: id(d.client_id), clientEmail: d.client_email, clientName: d.client_name, freelancerId: id(d.freelancer_id), freelancerEmail: d.freelancer_email, freelancerName: d.freelancer_name, proposedBudget: d.proposed_budget, estimatedDays: d.estimated_days, coverNote: d.cover_note, submittedAt: d.submitted_at, deliverableUrl: d.deliverable_url, completionDate: d.completion_date }; }
function payment(d) { return d && { ...d, _id: id(d._id), taskId: id(d.task_id), taskTitle: d.task_title, clientEmail: d.client_email, freelancerEmail: d.freelancer_email, paymentStatus: d.payment_status, escrowStatus: d.escrow_status || "released", paidAt: d.paid_at }; }
function event(d) { return d && { _id: id(d._id), type: d.type, body: d.body, taskId: id(d.task_id), taskTitle: d.task_title, actorId: id(d.actor_id), actorName: d.actor_name, readAt: d.read_at, createdAt: d.created_at }; }
function review(d) { return d && { _id: id(d._id), taskTitle: d.task_title, reviewerName: d.reviewer_name || "Client", rating: d.rating, comment: d.comment, createdAt: d.created_at }; }
function maskEmail(value) {
  const [name, domain] = String(value || "").split("@");
  return domain ? `${name[0]}***@${domain}` : "";
}
module.exports = { task, publicTask, publicFreelancer, proposal, payment, event, review, maskEmail };
