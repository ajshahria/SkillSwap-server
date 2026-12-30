const test = require("node:test");
const assert = require("node:assert/strict");
const { matchTask } = require("../src/matching");
test("scores coverage of the skills a task lists", () => {
  const task = { title: "Build a page", description: "Landing page", skills: ["React", "Next.js"] };
  assert.deepEqual(matchTask(task, ["react", "Figma"]), { score: 50, matchedSkills: ["react"] });
  assert.equal(matchTask(task, ["React", "Next.js"]).score, 100);
});
test("falls back to whole words in the text for tasks without skills", () => {
  const task = { title: "Fix our Node.js API", description: "Written in JavaScript with C++ parts" };
  assert.deepEqual(matchTask(task, ["Node.js", "Java", "C++"]).matchedSkills, ["Node.js", "C++"]);
});
test("a freelancer without skills never matches", () => {
  assert.equal(matchTask({ title: "Anything", description: "At all" }).score, 0);
});
