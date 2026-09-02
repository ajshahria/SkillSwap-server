const id = (value) => value?.toString?.() || value;
function task(d) { return d && { ...d, _id: id(d._id), clientId: id(d.client_id), clientEmail: d.client_email, clientName: d.client_name }; }
function proposal(d) { return d && { ...d, _id: id(d._id), taskId: id(d.task_id), taskTitle: d.task_title, clientId: id(d.client_id), clientEmail: d.client_email, clientName: d.client_name, freelancerId: id(d.freelancer_id), freelancerEmail: d.freelancer_email, freelancerName: d.freelancer_name, proposedBudget: d.proposed_budget, estimatedDays: d.estimated_days, coverNote: d.cover_note, submittedAt: d.submitted_at, deliverableUrl: d.deliverable_url, completionDate: d.completion_date }; }
function payment(d) { return d && { ...d, _id: id(d._id), taskId: id(d.task_id), clientEmail: d.client_email, freelancerEmail: d.freelancer_email, paymentStatus: d.payment_status, paidAt: d.paid_at }; }
module.exports = { task, proposal, payment };
