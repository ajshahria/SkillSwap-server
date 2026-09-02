const { ObjectId } = require("mongodb");
const { HttpError } = require("./http");
const categories = ["Design", "Writing", "Development", "Marketing", "Other"];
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
function validateTask(body) {
  const deadline = new Date(body.deadline);
  if (Number.isNaN(deadline.getTime())) throw new HttpError(400, "deadline is invalid");
  return {
    title: text(body.title, "title", { min: 4, max: 120 }), category: choice(body.category, categories, "category"),
    description: text(body.description, "description", { min: 20, max: 4000 }), budget: positiveNumber(body.budget, "budget"), deadline,
  };
}
module.exports = { categories, text, email, positiveNumber, objectId, choice, safeUrl, validateTask };
