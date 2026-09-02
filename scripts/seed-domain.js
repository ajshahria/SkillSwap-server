require("dotenv").config();
const { connectDatabase, getCollections, client } = require("../src/database");

async function seed() {
  await connectDatabase();
  const { users, tasks } = await getCollections();
  const clientUser = await users.findOne({ email: "clientuser1@gmail.com" });
  if (!clientUser) throw new Error("Create the client test account before seeding domain data");
  await users.updateOne(
    { email: "freelanceruser3@gmail.com" },
    { $set: { skills: ["React", "Next.js", "UI Design"], bio: "Frontend freelancer focused on responsive, accessible products.", hourlyRate: 35, rating: 5, completedJobs: 0 } }
  );
  const existing = await tasks.countDocuments();
  if (existing === 0) {
    const now = new Date();
    const examples = [
      ["Design a clean startup logo", "Design", 120],
      ["Write a product launch article", "Writing", 90],
      ["Build a responsive landing page", "Development", 280],
      ["Create a social media campaign", "Marketing", 160],
      ["Fix accessibility issues in a React app", "Development", 210],
      ["Prepare a brand style guide", "Design", 190],
    ];
    await tasks.insertMany(examples.map(([title, category, budget], index) => ({
      title, category,
      description: `${title} with clear deliverables, source files, and a concise handoff document for the client.`,
      budget,
      deadline: new Date(now.getTime() + (index + 7) * 86400000),
      client_id: clientUser._id,
      client_email: clientUser.email,
      client_name: clientUser.name,
      status: "open",
      deliverable_url: "",
      createdAt: new Date(now.getTime() - index * 3600000),
    })));
  }
  console.log("SkillSwap domain seed complete");
}

seed().finally(() => client.close());
