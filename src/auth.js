const { createRemoteJWKSet, jwtVerify } = require("jose-cjs");
const { env } = require("./config");
const { getCollections } = require("./database");
const { HttpError, asyncHandler } = require("./http");
const jwks = createRemoteJWKSet(new URL(`${env.primaryClientUrl}/api/auth/jwks`));
const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) throw new HttpError(401, "Authentication required");
  const { payload } = await jwtVerify(header.slice(7), jwks).catch(() => { throw new HttpError(401, "Invalid or expired session"); });
  const { users } = await getCollections();
  // Role and blocked state come from the database, never from the token.
  const user = await users.findOne({ email: String(payload.email || "").toLowerCase() });
  if (!user || user.isBlocked) throw new HttpError(401, "Account is unavailable");
  if (user.isDemo && user.role === "admin" && req.method !== "GET") throw new HttpError(403, "The demo admin is read-only");
  req.user = user; next();
});
const allowRoles = (...roles) => (req, _res, next) => roles.includes(req.user?.role) ? next() : next(new HttpError(403, "Forbidden for this account role"));
module.exports = { authenticate, allowRoles };
