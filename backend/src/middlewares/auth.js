import crypto from "crypto";
import jwt from "jsonwebtoken";

let ephemeralSecret;

export function getJwtSecret() {
  const configured = process.env.JWT_SECRET?.trim();
  if (
    configured &&
    configured !== "cas-secret-key-change-in-production" &&
    configured !== "replace-with-a-long-random-jwt-secret"
  ) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be configured in production.");
  }
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString("hex");
    console.warn(
      "Warning: JWT_SECRET not set or using placeholder; generated ephemeral dev secret."
    );
  }
  return ephemeralSecret;
}

export const TIMETABLE_ONLY_EMAIL = (
  process.env.TIMETABLE_ONLY_EMAIL || "shanmugasundaram@college.edu"
).toLowerCase();

/**
 * Middleware: verify JWT and attach user info to req.user
 */
export function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const token = header.split(" ")[1];
    const decoded = jwt.verify(token, getJwtSecret());
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

/**
 * Middleware: require the logged-in user to have role = HOD
 * Must be used AFTER requireAuth
 */
export function requireHOD(req, res, next) {
  if (!req.user || req.user.role !== "HOD") {
    return res.status(403).json({ error: "HOD access required" });
  }
  next();
}

/**
 * Middleware: require HOD role or designated timetable coordinator account
 */
export function requireTimetableEditor(req, res, next) {
  const email = req.user?.email?.toLowerCase();
  if (req.user && (req.user.role === "HOD" || email === TIMETABLE_ONLY_EMAIL)) {
    return next();
  }
  return res.status(403).json({ error: "Timetable management access required" });
}
