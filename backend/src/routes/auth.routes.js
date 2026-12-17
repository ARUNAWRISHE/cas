import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { pool } from "../config/db.js";
import { getJwtSecret, TIMETABLE_ONLY_EMAIL } from "../middlewares/auth.js";

const router = Router();

/**
 * POST /api/auth/login
 * Validates staff credentials and returns JWT with department info.
 * Optional body field: portal = "hod" | "timetable"
 */
router.post("/login", async (req, res) => {
  try {
    const { email, password, portal } = req.body || {};

    if (!email || !password || typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const isTimetableOnlyUser = normalizedEmail === TIMETABLE_ONLY_EMAIL;

    if (portal === "timetable" && !isTimetableOnlyUser) {
      return res.status(403).json({ error: "Timetable portal is restricted" });
    }

    if (portal === "hod" && isTimetableOnlyUser) {
      return res.status(403).json({ error: "Use timetable access for this account" });
    }

    const staffResult = await pool.query(
      `SELECT s.id, s.name, s.email, s.password_hash, s.role, s.department_id,
              d.name AS department_name
       FROM staff s
       JOIN departments d ON d.id = s.department_id
       WHERE LOWER(s.email) = $1`,
      [normalizedEmail]
    );

    if (staffResult.rows.length === 0) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const staff = staffResult.rows[0];

    if (portal === "hod" && staff.role !== "HOD") {
      return res.status(403).json({ error: "Only HODs can log in to this portal" });
    }

    if (portal === "timetable" && !["HOD", "STAFF"].includes(staff.role)) {
      return res.status(403).json({ error: "Role not allowed for timetable portal" });
    }

    if (!staff.password_hash) {
      return res.status(401).json({
        error: "Password not set. Contact admin to set your password.",
      });
    }

    const passwordValid = await bcrypt.compare(password, staff.password_hash);
    if (!passwordValid) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const payload = {
      id: staff.id,
      email: staff.email,
      name: staff.name,
      role: staff.role,
      department_id: staff.department_id,
      department_name: staff.department_name,
    };

    const token = jwt.sign(payload, getJwtSecret(), { expiresIn: "12h" });

    res.json({
      token,
      user: payload,
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ error: "Login failed" });
  }
});

/**
 * GET /api/auth/me
 * Returns the current user info from a valid JWT (for session restore)
 */
router.get("/me", async (req, res) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "No token" });
  }

  try {
    const token = header.split(" ")[1];
    const decoded = jwt.verify(token, getJwtSecret());
    res.json({ user: decoded });
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
});

export default router;
