require("dotenv").config();
const { connectDatabase, getCollections, client } = require("../src/database");

async function seed() {
  await connectDatabase();
  const { users, tasks } = await getCollections();
  const now = new Date();
  const featuredFreelancers = [
    {
      name: "Farhan Karim", email: "farhan.karim@example.com", title: "Frontend Developer",
      image: "/freelancers/farhan-karim.webp", skills: ["React", "Next.js", "TypeScript"],
      bio: "Frontend developer building fast, accessible interfaces for startups and growing teams.",
      hourlyRate: 42, rating: 4.9, completedJobs: 86,
    },
    {
      name: "Sabiha Noor", email: "sabiha.noor@example.com", title: "Brand & UI Designer",
      image: "/freelancers/sabiha-noor.webp", skills: ["Figma", "Branding", "UI Design"],
      bio: "Brand and interface designer turning early ideas into distinctive, practical visual systems.",
      hourlyRate: 38, rating: 4.9, completedJobs: 73,
    },
    {
      name: "Tanim Chowdhury", email: "tanim.chowdhury@example.com", title: "Motion Graphics Artist",
      image: "/freelancers/tanim-chowdhury.webp", skills: ["After Effects", "Video", "Animation"],
      bio: "Motion specialist creating concise explainers, product reels, and polished launch content.",
      hourlyRate: 36, rating: 4.8, completedJobs: 64,
    },
    {
      name: "Meher Afroz", email: "meher.afroz@example.com", title: "UX Researcher & Writer",
      image: "/freelancers/meher-afroz.webp", skills: ["UX Research", "Content", "Strategy"],
      bio: "UX researcher and content strategist helping teams make complex products easier to understand.",
      hourlyRate: 44, rating: 4.8, completedJobs: 58,
    },
    {
      name: "Rafiul Islam", email: "rafiul.islam@example.com", title: "Digital Marketing Strategist",
      image: "/freelancers/rafiul-islam.webp", skills: ["SEO", "Campaigns", "Analytics"],
      bio: "Digital marketing strategist focused on measurable campaigns, practical SEO, and clear reporting.",
      hourlyRate: 40, rating: 4.7, completedJobs: 69,
    },
  ];

  await users.bulkWrite(featuredFreelancers.map((profile, index) => ({
    updateOne: {
      filter: { email: profile.email },
      update: {
        $set: {
          ...profile,
          role: "freelancer",
          plan: "freelancer_elite",
          emailVerified: true,
          isBlocked: false,
          updatedAt: now,
        },
        $setOnInsert: { createdAt: new Date(now.getTime() - (index + 30) * 86400000) },
      },
      upsert: true,
    },
  })));

  const clientUser = await users.findOne({ email: "clientuser1@gmail.com" });
  if (!clientUser) throw new Error("Create the client test account before seeding domain data");
  await users.updateOne(
    { email: "freelanceruser3@gmail.com" },
    {
      $set: {
        name: "Imran Hossain",
        title: "Full-Stack Engineer",
        image: "/freelancers/imran-hossain.webp",
        skills: ["Node.js", "React", "MongoDB"],
        bio: "Full-stack engineer delivering dependable web products from API design through polished interfaces.",
        hourlyRate: 48,
        rating: 5,
        completedJobs: 92,
      },
    }
  );
  const existing = await tasks.countDocuments();
  if (existing === 0) {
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
