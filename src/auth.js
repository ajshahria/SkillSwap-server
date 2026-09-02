const { createRemoteJWKSet, jwtVerify } = require("jose-cjs");
const { env } = require("./config");
const { getCollections } = require("./database");
const { HttpError, asyncHandler } = require("./http");
const jwks = createRemoteJWKSet(new URL(`${env.primaryClientUrl}/api/auth/jwks`));
const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) throw new HttpError(401, "Authentication required");
  try {
    const { payload } = await jwtVerify(header.slice(7), jwks);
    const { users } = await getCollections();
    const user = await users.findOne({ email: String(payload.email || "").toLowerCase() });
    if (!user || user.isBlocked) throw new HttpError(401, "Account is unavailable");
    req.user = user; next();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(401, "Invalid or expired session");
  }
});
const allowRoles = (...roles) => (req, _res, next) => roles.includes(req.user?.role) ? next() : next(new HttpError(403, "Forbidden for this account role"));
module.exports = { authenticate, allowRoles };
