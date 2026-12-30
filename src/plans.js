const plans = {
  freelancer_basic: { id: "freelancer_basic", name: "Basic", price: 0, proposalLimit: 5 },
  freelancer_growth: { id: "freelancer_growth", name: "Growth", price: 14, proposalLimit: 30 },
  freelancer_elite: { id: "freelancer_elite", name: "Elite", price: 39, proposalLimit: 100 },
};
const planFor = (user) => plans[user?.plan] || plans.freelancer_basic;
function startOfMonth(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
module.exports = { plans, planFor, startOfMonth };
