const { ObjectId } = require("mongodb");
const { HttpError } = require("./http");
const categories = ["Design", "Writing", "Development", "Marketing", "Other"];
const taskStatuses = ["open", "In Progress", "Submitted", "Completed"];
const proposalStatuses = ["pending", "Accepted", "Rejected", "Completed"];
function text(value, field, { min = 1, max = 2000, optional = false } = {}) {
  if (optional && (value === undefined || value === null || value === "")) return undefined;
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) throw new HttpError(400, `${field} must contain ${min}-${max} characters`);
  return value.trim();
}
function email(value, field = "email") {
  const clean = text(value, field, { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new HttpError(400, `${field} is invalid`);
  return clean;
}
function positiveNumber(value, field) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new HttpError(400, `${field} must be greater than zero`);
  return number;
}
function objectId(value, field = "id") {
  if (!ObjectId.isValid(value)) throw new HttpError(400, `${field} is invalid`);
  return new ObjectId(value);
}
function choice(value, values, field) {
  if (!values.includes(value)) throw new HttpError(400, `${field} must be one of: ${values.join(", ")}`);
  return value;
}
function safeUrl(value, field, optional = false) {
  if (optional && !value) return "";
  const clean = text(value, field, { max: 2048 });
  try { const url = new URL(clean); if (!["http:", "https:"].includes(url.protocol)) throw new Error(); return url.toString(); }
  catch { throw new HttpError(400, `${field} must be a valid HTTP(S) URL`); }
}
function skillList(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) throw new HttpError(400, "skills must be an array of at most 20 items");
  return [...new Set(value.map((skill) => text(skill, "skill", { max: 40 })))];
}
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function validateTask(body) {
  const deadline = new Date(body.deadline);
  if (Number.isNaN(deadline.getTime())) throw new HttpError(400, "deadline is invalid");
  // A date-only deadline means the end of that day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(body.deadline)) deadline.setUTCHours(23, 59, 59, 999);
  if (deadline < new Date()) throw new HttpError(400, "deadline must be in the future");
  return {
    title: text(body.title, "title", { min: 4, max: 120 }), category: choice(body.category, categories, "category"),
    description: text(body.description, "description", { min: 20, max: 4000 }), budget: positiveNumber(body.budget, "budget"), deadline, skills: skillList(body.skills),
  };
}
module.exports = { categories, taskStatuses, proposalStatuses, skillList, escapeRegex, text, email, positiveNumber, objectId, choice, safeUrl, validateTask };
