const normalize = (value) => String(value).trim().toLowerCase();

function mentions(text, skill) {
  const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(text);
}

// Explainable on purpose: the UI shows matchedSkills, so a score can always be justified.
// Tasks that list skills are scored on coverage of that list. Older tasks without a list
// fall back to skills named in the text, where three hits count as a full match.
function matchTask(task, freelancerSkills = []) {
  const required = new Set((task.skills || []).map(normalize));
  const text = normalize(`${task.title} ${task.description}`);
  const matchedSkills = freelancerSkills.filter((skill) => {
    const clean = normalize(skill);
    return clean && (required.size ? required.has(clean) : mentions(text, clean));
  });
  const score = Math.min(1, matchedSkills.length / (required.size || 3));
  return { score: Math.round(score * 100), matchedSkills };
}
module.exports = { matchTask };
