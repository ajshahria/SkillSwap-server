// Creates (or resets) the demo accounts and their data. It only ever deletes records that
// belong to accounts flagged isDemo, so it is safe to run next to real users.
// Ratings and job counts are calculated from the seeded reviews, not typed in.
require("dotenv").config();
const { connectDatabase, client } = require("../src/database");
const { buildEvent } = require("../src/services/events");

const day = 86400000;
const accounts = [
  { key: "client", role: "client", name: "Nadia Rahman", email: "demo-client@example.com" },
  { key: "admin", role: "admin", name: "Demo Admin", email: "demo-admin@example.com" },
  { key: "freelancer", role: "freelancer", name: "Arif Hasan", email: "demo-freelancer@example.com", title: "Full-Stack Developer", skills: ["React", "Next.js", "Node.js", "MongoDB", "Accessibility"], hourlyRate: 45, bio: "Full-stack developer who ships accessible React interfaces and the APIs behind them." },
  { key: "farhan", role: "freelancer", name: "Farhan Karim", email: "farhan.karim@example.com", title: "Frontend Developer", image: "/freelancers/farhan-karim.webp", skills: ["React", "Next.js", "TypeScript"], hourlyRate: 42, bio: "Frontend developer building fast, accessible interfaces for startups and growing teams." },
  { key: "sabiha", role: "freelancer", name: "Sabiha Noor", email: "sabiha.noor@example.com", title: "Brand & UI Designer", image: "/freelancers/sabiha-noor.webp", skills: ["Figma", "Branding", "UI Design"], hourlyRate: 38, bio: "Brand and interface designer turning early ideas into distinctive, practical visual systems." },
  { key: "tanim", role: "freelancer", name: "Tanim Chowdhury", email: "tanim.chowdhury@example.com", title: "Motion Graphics Artist", image: "/freelancers/tanim-chowdhury.webp", skills: ["After Effects", "Video", "Animation"], hourlyRate: 36, bio: "Motion specialist creating concise explainers, product reels and polished launch content." },
  { key: "meher", role: "freelancer", name: "Meher Afroz", email: "meher.afroz@example.com", title: "UX Researcher & Writer", image: "/freelancers/meher-afroz.webp", skills: ["UX Research", "Content", "Strategy"], hourlyRate: 44, bio: "UX researcher and content strategist helping teams make complex products easier to understand." },
  { key: "rafiul", role: "freelancer", name: "Rafiul Islam", email: "rafiul.islam@example.com", title: "Digital Marketing Strategist", image: "/freelancers/rafiul-islam.webp", skills: ["SEO", "Campaigns", "Analytics"], hourlyRate: 40, bio: "Digital marketing strategist focused on measurable campaigns, practical SEO and clear reporting." },
];
const open = [
  ["Fix keyboard navigation in a React dashboard", "Development", 210, 9, ["React", "Accessibility"], "Our dashboard menus and dialogs cannot be used without a mouse. Fix focus order, focus trapping and escape handling, and list what you changed so we can test it."],
  ["Build a responsive landing page in Next.js", "Development", 280, 14, ["Next.js", "React"], "We have a finished Figma design for a single landing page. Build it in Next.js, matching the design from 360px phones up to large screens, with a Lighthouse score above 90."],
  ["Add CSV export to a Node.js API", "Development", 150, 7, ["Node.js", "MongoDB"], "Add an endpoint that streams filtered orders as CSV without loading them all into memory. The API uses Express and MongoDB. Include tests for empty and very large results."],
  ["Design a logo for a neighbourhood bakery", "Design", 120, 12, ["Branding"], "A warm, simple mark that works on a shop sign, paper bags and a small phone icon. Please deliver SVG and PNG files, plus one page of usage notes."],
  ["Edit a 45-second product reel", "Marketing", 160, 10, ["Video", "Animation"], "Raw clips and a script are ready. Cut a vertical reel with captions, light motion graphics and licensed music. Two rounds of small changes are expected."],
  ["Write onboarding emails for a budgeting app", "Writing", 130, 15, ["Content", "UX Research"], "Five short emails that take a new user from sign-up to their first monthly budget. Friendly tone, no jargon, and one clear action in each email."],
  ["Audit SEO for a small online shop", "Marketing", 180, 18, ["SEO", "Analytics"], "Review 30 product pages and send a prioritised list of fixes with the reasoning behind each. We need to know what to do first, not a raw tool export."],
];
const completed = [
  ["Rebuild a checkout form with clear errors", "Development", 240, "freelancer", 5, "Clean code and clear notes. The new error messages cut our support questions."],
  ["Speed up a slow product listing page", "Development", 190, "freelancer", 4, "Good result and well explained. Delivered a day later than planned."],
  ["Convert a dashboard to TypeScript", "Development", 320, "farhan", 5, "Careful, steady work with small pull requests that were easy to review."],
  ["Create a brand guide for a coffee roaster", "Design", 260, "sabiha", 5, "Understood the brief straight away. The guide is practical and we use it weekly."],
  ["Animate an explainer for a savings app", "Marketing", 230, "tanim", 4, "Lovely animation. We needed one extra round to get the pacing right."],
  ["Interview six users and summarise findings", "Writing", 300, "meher", 5, "Sharp questions and an honest summary that changed our roadmap."],
  ["Plan a spring email campaign", "Marketing", 170, "rafiul", 4, "Solid plan with clear targets and simple reporting."],
];

async function seed() {
  const { users, tasks, proposals, payments, reviews, events } = await connectDatabase();
  const now = Date.now(); const ago = (days) => new Date(now - days * day); const ahead = (days) => new Date(now + days * day);

  const people = {};
  for (const { key, ...profile } of accounts) {
    people[key] = await users.findOneAndUpdate({ email: profile.email }, {
      $set: { ...profile, isDemo: true, isBlocked: false, emailVerified: true, plan: profile.role === "freelancer" ? "freelancer_growth" : "", completedJobs: 0, reviewCount: 0, rating: null, updatedAt: new Date() },
      $setOnInsert: { createdAt: ago(120) },
    }, { upsert: true, returnDocument: "after" });
  }
  const demoIds = Object.values(people).map((user) => user._id);
  const oldTasks = (await tasks.find({ client_id: { $in: demoIds } }).toArray()).map((task) => task._id);
  await Promise.all([proposals, payments, reviews, events].map((collection) => collection.deleteMany({ task_id: { $in: oldTasks } })));
  await tasks.deleteMany({ _id: { $in: oldTasks } });
  await proposals.deleteMany({ freelancer_id: { $in: demoIds }, status: "pending" });

  const owner = people.client;
  const addTask = async (fields) => {
    const task = { client_id: owner._id, client_email: owner.email, client_name: owner.name, deliverable_url: "", status: "open", skills: [], ...fields };
    await tasks.insertOne(task); return task;
  };
  const addProposal = async (task, person, fields) => {
    const proposal = {
      task_id: task._id, task_title: task.title, client_id: owner._id, client_email: owner.email, client_name: owner.name,
      freelancer_id: person._id, freelancer_email: person.email, freelancer_name: person.name, proposed_budget: task.budget, estimated_days: 5,
      cover_note: "I have done similar work recently and can start this week. I will share progress early so you can steer it.", status: "pending", submitted_at: ago(1), ...fields,
    };
    await proposals.insertOne(proposal); return proposal;
  };
  const addPayment = (task, person, escrow, paidAt) => payments.insertOne({
    client_email: owner.email, freelancer_email: person.email, task_id: task._id, task_title: task.title, amount: task.budget,
    transaction_id: `demo_${task._id}`, payment_status: "paid", escrow_status: escrow, paid_at: paidAt,
  });
  const addEvents = (task, rows) => events.insertMany(rows.map(([type, actor, recipient, at, body, read]) => ({
    ...buildEvent({ type, task, actor, recipientId: recipient._id, body, audience: type === "proposal_received" ? "private" : "project" }), created_at: at, read_at: read ? at : null,
  })));

  for (const [index, [title, category, budget, days, skills, description]] of open.entries()) {
    const task = await addTask({ title, category, budget, skills, description, deadline: ahead(days), createdAt: new Date(now - index * 5 * 3600000) });
    if (index === 1) {
      await addProposal(task, people.farhan, { proposed_budget: 270, estimated_days: 6, cover_note: "I build marketing pages in Next.js most weeks. I would start with the mobile layout and send a preview link on day two." });
      await addEvents(task, [["proposal_received", people.farhan, owner, ago(0.2), ""]]);
    }
    if (index === 3) await addProposal(task, people.sabiha, { proposed_budget: 130, estimated_days: 4, cover_note: "I would bring three rough directions first, then refine one. Shop signage is something I have designed before." });
  }

  const active = await addTask({ title: "Connect a booking form to Google Calendar", category: "Development", budget: 220, skills: ["Node.js"], description: "Bookings from our website form should appear in a shared calendar, with double bookings prevented and a clear message when a slot is taken.", status: "In Progress", deadline: ahead(8), createdAt: ago(6), freelancer_id: people.freelancer._id });
  await addProposal(active, people.freelancer, { status: "Accepted", submitted_at: ago(5) });
  await addPayment(active, people.freelancer, "held", ago(4));
  await addEvents(active, [
    ["hired", owner, people.freelancer, ago(4), "", true],
    ["message", people.freelancer, owner, ago(3), "Thanks for hiring me. Should a cancelled booking free its slot straight away?", true],
    ["message", owner, people.freelancer, ago(2.8), "Yes please, straight away.", false],
  ]);

  const submitted = await addTask({ title: "Write tests for a payments module", category: "Development", budget: 260, skills: ["Node.js"], description: "Add integration tests around our payment code, including failed cards and repeated webhook calls. We want to refactor it next month with confidence.", status: "Submitted", deadline: ahead(5), createdAt: ago(12), submittedAt: ago(0.5), freelancer_id: people.freelancer._id, deliverable_url: "https://example.com/deliverables/payment-tests" });
  await addProposal(submitted, people.freelancer, { status: "Accepted", submitted_at: ago(11), deliverable_url: submitted.deliverable_url });
  await addPayment(submitted, people.freelancer, "held", ago(10));
  await addEvents(submitted, [
    ["hired", owner, people.freelancer, ago(10), "", true],
    ["delivered", people.freelancer, owner, ago(3), "https://example.com/deliverables/payment-tests-draft", true],
    ["changes_requested", owner, people.freelancer, ago(2), "Great start. Please also cover the case where the same webhook arrives twice.", true],
    ["delivered", people.freelancer, owner, ago(0.5), submitted.deliverable_url, false],
  ]);

  for (const [index, [title, category, budget, key, rating, comment]] of completed.entries()) {
    const person = people[key]; const finished = ago(20 + index * 9); const started = ago(27 + index * 9);
    const url = "https://example.com/deliverables/finished-work";
    const task = await addTask({ title, category, budget, description: `${title}. Finished project with an agreed scope, a review round and a short handover note.`, status: "Completed", deadline: finished, createdAt: started, completedAt: finished, freelancer_id: person._id, deliverable_url: url });
    await addProposal(task, person, { status: "Completed", submitted_at: started, completion_date: finished, deliverable_url: url });
    await addPayment(task, person, "released", started);
    await addEvents(task, [["hired", owner, person, started, "", true], ["delivered", person, owner, finished, url, true], ["approved", owner, person, finished, "", true], ["reviewed", owner, person, finished, comment, true]]);
    await reviews.insertOne({ task_id: task._id, task_title: title, reviewer_email: owner.email, reviewer_name: owner.name, reviewee_email: person.email, rating, comment, created_at: finished });
  }
  for (const person of Object.values(people).filter((user) => user.role === "freelancer")) {
    const rows = await reviews.find({ reviewee_email: person.email }).toArray();
    if (rows.length) await users.updateOne({ _id: person._id }, { $set: { rating: rows.reduce((sum, row) => sum + row.rating, 0) / rows.length, reviewCount: rows.length, completedJobs: rows.length } });
  }
  return { people };
}
module.exports = { seed };
if (require.main === module) {
  seed().then(() => console.log("Demo data is ready"))
    .catch((error) => { console.error("Seed failed:", error.message); process.exitCode = 1; })
    .finally(() => client.close());
}
