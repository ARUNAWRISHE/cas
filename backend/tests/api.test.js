import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-cas-jwt-secret-key-32-characters-long";

import app from "../src/app.js";
import { pool } from "../src/config/db.js";
import { getJwtSecret } from "../src/middlewares/auth.js";

let server;
let baseUrl;
let queryHandler = async () => ({ rows: [], rowCount: 0 });
const originalPoolQuery = pool.query.bind(pool);

async function request(path, { method = "GET", body, token, origin } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (origin) headers.Origin = origin;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test.before(async () => {
  pool.query = (...args) => queryHandler(...args);
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  pool.query = originalPoolQuery;
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("health endpoint and CORS rejection", async () => {
  const ok = await request("/health");
  assert.equal(ok.status, 200);
  assert.equal(ok.data.status, "OK");

  const corsBlocked = await request("/health", {
    origin: "https://evil.example.com",
  });
  assert.equal(corsBlocked.status, 403);
});

test("login validates missing body safely and checks bcrypt password", async () => {
  // Previously crashed with TypeError when email was missing
  const missing = await request("/api/auth/login", {
    method: "POST",
    body: {},
  });
  assert.equal(missing.status, 400);

  const hash = await bcrypt.hash("HodSecret123", 10);
  queryHandler = async (sql, params) => {
    if (sql.includes("FROM staff s")) {
      assert.equal(params[0], "hod.cse@kgkite.ac.in");
      return {
        rows: [
          {
            id: "11111111-1111-1111-1111-111111111111",
            name: "Dr. CSE",
            email: "hod.cse@kgkite.ac.in",
            password_hash: hash,
            role: "HOD",
            department_id: "dept-cse",
            department_name: "CSE",
          },
        ],
        rowCount: 1,
      };
    }
    return { rows: [], rowCount: 0 };
  };

  const wrongPw = await request("/api/auth/login", {
    method: "POST",
    body: {
      email: "hod.cse@kgkite.ac.in",
      password: "wrong",
      portal: "hod",
    },
  });
  assert.equal(wrongPw.status, 401);

  const goodLogin = await request("/api/auth/login", {
    method: "POST",
    body: {
      email: "HOD.CSE@kgkite.ac.in",
      password: "HodSecret123",
      portal: "hod",
    },
  });
  assert.equal(goodLogin.status, 200);
  assert.ok(goodLogin.data.token);
  assert.equal(goodLogin.data.user.department_id, "dept-cse");
});

test("timetable mutations enforce HOD/editor role and validate Sunday day_of_week=0", async () => {
  const staffToken = jwt.sign(
    {
      id: "staff-1",
      email: "teacher@kgkite.ac.in",
      role: "STAFF",
      department_id: "dept-cse",
    },
    getJwtSecret(),
    { expiresIn: "1h" }
  );

  // Regular STAFF user cannot create classes or modify staff
  const forbidden = await request("/api/timetable/classes", {
    method: "POST",
    token: staffToken,
    body: {
      class_name: "CSE-A",
      department_id: "dept-cse",
      day_of_week: 1,
      start_time: "08:00:00",
      end_time: "08:45:00",
      subject: "OS",
      staff_id: "11111111-1111-1111-1111-111111111111",
    },
  });
  assert.equal(forbidden.status, 403);

  const hodToken = jwt.sign(
    {
      id: "hod-1",
      email: "hod.cse@kgkite.ac.in",
      role: "HOD",
      department_id: "dept-cse",
    },
    getJwtSecret(),
    { expiresIn: "1h" }
  );

  // Invalid time range rejected
  const badTime = await request("/api/timetable/timetable", {
    method: "POST",
    token: hodToken,
    body: {
      class_name: "CSE-A",
      department_id: "dept-cse",
      day_of_week: 0,
      start_time: "10:00:00",
      end_time: "09:00:00",
      subject: "OS",
      staff_id: "11111111-1111-1111-1111-111111111111",
    },
  });
  assert.equal(badTime.status, 400);

  // day_of_week=0 is valid (not rejected as falsy)
  queryHandler = async (sql) => {
    if (sql.includes("INSERT INTO timetable")) {
      return { rows: [{ id: "tt-1", day_of_week: 0 }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  const sundayEntry = await request("/api/timetable/timetable", {
    method: "POST",
    token: hodToken,
    body: {
      class_name: "CSE-A",
      department_id: "dept-cse",
      day_of_week: 0,
      start_time: "08:00:00",
      end_time: "08:45:00",
      subject: "OS",
      staff_id: "11111111-1111-1111-1111-111111111111",
    },
  });
  assert.equal(sundayEntry.status, 201);
});

test("HOD generate-alter-requests and swap-candidates scope to HOD department", async () => {
  const hodToken = jwt.sign(
    {
      id: "hod-1",
      email: "hod.cse@kgkite.ac.in",
      role: "HOD",
      department_id: "dept-cse",
    },
    getJwtSecret(),
    { expiresIn: "1h" }
  );

  let capturedDeptParam = null;
  queryHandler = async (sql, params) => {
    if (sql.includes("SELECT COUNT(*) AS count FROM attendance")) {
      return { rows: [{ count: "5" }], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO alter_requests")) {
      capturedDeptParam = params?.[0];
      return { rows: [], rowCount: 2 };
    }
    return { rows: [], rowCount: 0 };
  };

  const genRes = await request("/api/hod/generate-alter-requests", {
    method: "POST",
    token: hodToken,
  });
  assert.equal(genRes.status, 200);
  assert.equal(genRes.data.inserted, 2);
  assert.equal(capturedDeptParam, "dept-cse");

  // Swap candidates rejects invalid time window
  const badWindow = await request(
    "/api/hod/swap-candidates?absent_staff_id=s1&start_time=11:00:00&end_time=10:00:00",
    { token: hodToken }
  );
  assert.equal(badWindow.status, 400);
});
