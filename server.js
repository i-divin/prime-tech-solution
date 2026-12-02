const crypto = require("node:crypto");
const path = require("node:path");
const readline = require("node:readline/promises");
const bcrypt = require("bcryptjs");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const session = require("express-session");
const helmet = require("helmet");
const { Pool } = require("pg");

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("unmatched-account-password", 12);
const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const CONFIGURED_SESSION_SECRET = process.env.SESSION_SECRET;
if (process.env.NODE_ENV === "production" &&
    (!CONFIGURED_SESSION_SECRET || CONFIGURED_SESSION_SECRET.length < 32)) {
  throw new Error("Set SESSION_SECRET to a random value of at least 32 characters in production.");
}
const SESSION_SECRET = CONFIGURED_SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const defaultPool = DATABASE_URL
  ? new Pool({
      connectionString: DATABASE_URL,
      max: Number(process.env.DB_POOL_MAX || 5),
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
    })
  : null;
const initializedPools = new WeakMap();

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS inquiries (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    company TEXT,
    service TEXT NOT NULL,
    subject TEXT,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'contacted', 'closed')),
    created_at TIMESTAMPTZ NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    expires BIGINT NOT NULL,
    data TEXT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS inquiries_created_at_idx ON inquiries(created_at)",
  "CREATE INDEX IF NOT EXISTS users_created_at_idx ON users(created_at)",
];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

class PostgresSessionStore extends session.Store {
  constructor(pool) {
    super();
    this.pool = pool;
  }

  get(sid, callback) {
    this.pool.query(
      "SELECT data FROM sessions WHERE sid = $1 AND expires > $2",
      [sid, Date.now()],
    ).then(({ rows }) => {
      callback(null, rows.length ? JSON.parse(rows[0].data) : null);
    }).catch(callback);
  }

  set(sid, value, callback = () => {}) {
    const expires = value.cookie && value.cookie.expires
      ? new Date(value.cookie.expires).getTime()
      : Date.now() + (value.cookie?.maxAge || 8 * 60 * 60 * 1000);
    this.pool.query(`
      INSERT INTO sessions (sid, expires, data)
      VALUES ($1, $2, $3)
      ON CONFLICT (sid) DO UPDATE
      SET expires = EXCLUDED.expires, data = EXCLUDED.data
    `, [sid, expires, JSON.stringify(value)]).then(() => callback(null)).catch(callback);
  }

  destroy(sid, callback = () => {}) {
    this.pool.query("DELETE FROM sessions WHERE sid = $1", [sid])
      .then(() => callback(null)).catch(callback);
  }

  touch(sid, value, callback = () => {}) {
    const expires = value.cookie && value.cookie.expires
      ? new Date(value.cookie.expires).getTime()
      : Date.now() + (value.cookie?.maxAge || 8 * 60 * 60 * 1000);
    this.pool.query("UPDATE sessions SET expires = $1 WHERE sid = $2", [expires, sid])
      .then(() => callback(null)).catch(callback);
  }
}

function initializeDatabase(pool) {
  const existing = initializedPools.get(pool);
  if (existing) return existing;
  const initialization = (async () => {
    for (const statement of SCHEMA) await pool.query(statement);
    await pool.query("DELETE FROM sessions WHERE expires <= $1", [Date.now()]);
  })();
  initializedPools.set(pool, initialization);
  initialization.catch(() => initializedPools.delete(pool));
  return initialization;
}

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isValidEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function readText(value, field, maxLength, { required = false } = {}) {
  if (typeof value !== "string") {
    if (required) throw new HttpError(400, `${field} is required.`);
    return "";
  }
  const text = value.trim();
  if (required && !text) throw new HttpError(400, `${field} is required.`);
  if (text.length > maxLength) throw new HttpError(400, `${field} must be ${maxLength} characters or fewer.`);
  return text;
}

function hasStrongPassword(value) {
  const characterCount = typeof value === "string" ? Array.from(value).length : 0;
  return typeof value === "string" &&
    characterCount >= 8 &&
    Buffer.byteLength(value, "utf8") <= 72 &&
    /[a-z]/.test(value) &&
    /[A-Z]/.test(value) &&
    /\d/.test(value) &&
    /[^A-Za-z0-9\s]/.test(value);
}

function readAdminPassword(value) {
  if (!hasStrongPassword(value)) {
    throw new Error("Use at least 8 characters, including uppercase and lowercase letters, a number, and a symbol (maximum 72 bytes).");
  }
  return value;
}

function readCustomerPassword(value) {
  if (!hasStrongPassword(value)) {
    throw new HttpError(400, "Use at least 8 characters, including uppercase and lowercase letters, a number, and a symbol (maximum 72 bytes).");
  }
  return value;
}

async function createAdminAccount(pool, emailValue, nameValue, passwordValue) {
  const email = normalizeEmail(emailValue);
  const name = typeof nameValue === "string" ? nameValue.trim() : "";
  if (!isValidEmail(email)) throw new Error("Enter a valid administrator email address.");
  if (!name || name.length > 120) throw new Error("Administrator name must be between 1 and 120 characters.");
  const password = readAdminPassword(passwordValue);
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const result = await pool.query(`
      INSERT INTO users (name, email, password_hash, role, created_at)
      VALUES ($1, $2, $3, 'admin', $4)
      RETURNING id
    `, [name, email, passwordHash, new Date().toISOString()]);
    return result.rows[0].id;
  } catch (error) {
    if (error.code === "23505") throw new Error("An account with that email already exists.");
    throw error;
  }
}

async function setAdminPasswordForAccount(pool, emailValue, passwordValue) {
  const email = normalizeEmail(emailValue);
  if (!isValidEmail(email)) throw new Error("Enter a valid administrator email address.");
  const password = readAdminPassword(passwordValue);
  const account = await pool.query("SELECT id FROM users WHERE email = $1 AND role = 'admin'", [email]);
  if (!account.rowCount) throw new Error("No administrator account was found with that email.");
  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [passwordHash, account.rows[0].id]);
}

function requireSameOrigin(req, res, next) {
  const origin = req.get("origin");
  if (!origin) return next();

  try {
    const parsedOrigin = new URL(origin);
    const requestOrigin = new URL(`${req.protocol}://${req.get("host")}`);
    if (parsedOrigin.origin === origin && parsedOrigin.origin === requestOrigin.origin) {
      return next();
    }
  } catch {
    return res.status(403).json({ error: "Cross-origin requests are not allowed." });
  }
  return res.status(403).json({ error: "Cross-origin requests are not allowed." });
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => error ? reject(error) : resolve());
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => error ? reject(error) : resolve());
  });
}

function createApp(pool) {
  const app = express();
  let databaseReady;

  if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        "default-src": ["'self'"],
        "base-uri": ["'self'"],
        "connect-src": ["'self'"],
        "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
        "img-src": ["'self'", "data:"],
        "object-src": ["'none'"],
        "script-src": ["'self'"],
        "style-src": ["'self'", "https://fonts.googleapis.com"],
      },
    },
    crossOriginEmbedderPolicy: false,
  }));
  app.use(express.json({ limit: "32kb" }));
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use("/api", requireSameOrigin);
  app.use("/api", (req, res, next) => {
    if (!pool) return next(new HttpError(503, "Set DATABASE_URL to a persistent PostgreSQL database."));
    if (!databaseReady) {
      databaseReady = initializeDatabase(pool).catch((error) => {
        databaseReady = null;
        throw error;
      });
    }
    databaseReady.then(() => next()).catch(next);
  });
  app.use("/api", session({
    name: "pts.sid",
    secret: SESSION_SECRET,
    store: new PostgresSessionStore(pool),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 8 * 60 * 60 * 1000,
    },
  }));

  const services = new Set([
    "Web Development",
    "Mobile App Development",
    "Graphic Design",
    "UI/UX Design",
    "SEO Services",
    "Digital Marketing",
    "E-Commerce Development",
    "Social Media Management",
    "Cloud Solutions",
    "Cybersecurity Services",
    "Maintenance & Support",
    "Performance Optimization",
    "Email Marketing Solutions",
    "AI & Machine Learning Solutions",
    "Motion Graphics & Video Editing",
    "Custom Software Development",
    "Content Management Systems",
    "Brand Strategy & Identity Design",
    "Other",
  ]);
  const inquiryStatuses = new Set(["new", "reviewing", "contacted", "closed"]);
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: process.env.NODE_ENV === "test" ? 100 : 8,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many attempts. Please wait a while before trying again." },
  });
  const inquiryLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many inquiries from this connection. Please try again later." },
  });

  const requireAuth = async (req, res, next) => {
    try {
      if (!req.session.userId) return res.status(401).json({ error: "Please sign in to continue." });
      const result = await pool.query(
        "SELECT id, name, email, role, is_active FROM users WHERE id = $1",
        [req.session.userId],
      );
      const user = result.rows[0];
      if (!user || !user.is_active) return res.status(401).json({ error: "Please sign in to continue." });
      req.user = user;
      next();
    } catch (error) {
      next(error);
    }
  };

  const requireAdmin = (req, res, next) => {
    requireAuth(req, res, (error) => {
      if (error) return next(error);
      if (req.user.role !== "admin") {
        return res.status(403).json({ error: "Administrator access is required." });
      }
      next();
    });
  };

  const requireCsrf = (req, res, next) => {
    const expected = req.session.csrfToken;
    const supplied = req.get("x-csrf-token");
    if (typeof expected !== "string" || typeof supplied !== "string" ||
        !/^[a-f0-9]{64}$/.test(supplied) ||
        !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))) {
      return res.status(403).json({ error: "Your session expired. Refresh the page and try again." });
    }
    next();
  };

  app.get("/api/csrf", (req, res) => {
    if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString("hex");
    res.json({ csrfToken: req.session.csrfToken });
  });

  app.post("/api/signup", authLimiter, requireCsrf, async (req, res) => {
    const name = readText(req.body?.name, "Name", 120, { required: true });
    const email = normalizeEmail(req.body?.email);
    if (!isValidEmail(email)) throw new HttpError(400, "Enter a valid email address.");
    const password = readCustomerPassword(req.body?.password);
    const passwordHash = await bcrypt.hash(password, 12);
    let result;
    try {
      result = await pool.query(`
        INSERT INTO users (name, email, password_hash, role, created_at)
        VALUES ($1, $2, $3, 'customer', $4)
        RETURNING id
      `, [name, email, passwordHash, new Date().toISOString()]);
    } catch (error) {
      if (error.code === "23505") throw new HttpError(409, "An account with that email already exists.");
      throw error;
    }
    await regenerateSession(req);
    req.session.userId = result.rows[0].id;
    req.session.csrfToken = crypto.randomBytes(32).toString("hex");
    await saveSession(req);
    res.status(201).json({
      user: { id: result.rows[0].id, name, email, role: "customer" },
      csrfToken: req.session.csrfToken,
    });
  });

  async function loginForRole(req, res, expectedRole) {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const result = isValidEmail(email)
      ? await pool.query(
          "SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = $1",
          [email],
        )
      : { rows: [] };
    const user = result.rows[0];
    const passwordMatches = await bcrypt.compare(password, user?.password_hash || DUMMY_PASSWORD_HASH);
    if (!user || !user.is_active || user.role !== expectedRole || !passwordMatches) {
      throw new HttpError(401, "Email or password is incorrect.");
    }
    await regenerateSession(req);
    req.session.userId = user.id;
    req.session.csrfToken = crypto.randomBytes(32).toString("hex");
    await saveSession(req);
    res.json({
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      csrfToken: req.session.csrfToken,
    });
  }

  app.post("/api/login", authLimiter, requireCsrf, (req, res) => loginForRole(req, res, "customer"));
  app.post("/api/admin/login", authLimiter, requireCsrf, (req, res) => loginForRole(req, res, "admin"));

  app.get("/api/me", requireAuth, (req, res) => {
    res.json({ user: { id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role } });
  });

  app.post("/api/logout", requireCsrf, (req, res, next) => {
    req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie("pts.sid", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      });
      res.json({ message: "You have signed out." });
    });
  });

  app.post("/api/inquiries", inquiryLimiter, requireCsrf, async (req, res) => {
    const name = readText(req.body?.name, "Name", 120, { required: true });
    const email = normalizeEmail(req.body?.email);
    if (!isValidEmail(email)) throw new HttpError(400, "Enter a valid email address.");
    const phone = readText(req.body?.phone, "Phone", 80) || null;
    const company = readText(req.body?.company, "Company", 180) || null;
    const service = readText(req.body?.service, "Service", 100, { required: true });
    if (!services.has(service)) throw new HttpError(400, "Choose a valid service.");
    const subject = readText(req.body?.subject, "Subject", 200) || null;
    const message = readText(req.body?.message, "Project details", 10000, { required: true });
    const result = await pool.query(`
      INSERT INTO inquiries (user_id, name, email, phone, company, service, subject, message, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id
    `, [req.session.userId || null, name, email, phone, company, service, subject, message, new Date().toISOString()]);
    res.status(201).json({ message: "Your inquiry has been received. Our team will be in touch.", id: result.rows[0].id });
  });

  app.get("/api/admin/inquiries", requireAdmin, async (req, res) => {
    const { rows } = await pool.query(`
      SELECT id, user_id, name, email, phone, company, service, subject, message, status, created_at
      FROM inquiries ORDER BY created_at DESC LIMIT 500
    `);
    res.json({ inquiries: rows });
  });

  app.patch("/api/admin/inquiries/:id", requireCsrf, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const status = req.body?.status;
    if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, "Invalid inquiry.");
    if (!inquiryStatuses.has(status)) throw new HttpError(400, "Choose a valid inquiry status.");
    const result = await pool.query("UPDATE inquiries SET status = $1 WHERE id = $2", [status, id]);
    if (!result.rowCount) throw new HttpError(404, "Inquiry not found.");
    res.json({ message: "Inquiry status updated." });
  });

  app.delete("/api/admin/inquiries/:id", requireCsrf, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, "Invalid inquiry.");
    const result = await pool.query("DELETE FROM inquiries WHERE id = $1", [id]);
    if (!result.rowCount) throw new HttpError(404, "Inquiry not found.");
    res.json({ message: "Inquiry deleted." });
  });

  app.get("/api/admin/users", requireAdmin, async (req, res) => {
    const { rows } = await pool.query(`
      SELECT id, name, email, role, is_active, created_at FROM users ORDER BY created_at DESC LIMIT 1000
    `);
    res.json({ users: rows });
  });

  app.patch("/api/admin/users/:id", requireCsrf, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const { isActive } = req.body || {};
    if (!Number.isSafeInteger(id) || id < 1 || typeof isActive !== "boolean") {
      throw new HttpError(400, "Choose a valid user status.");
    }
    const targetResult = await pool.query("SELECT id, role, is_active FROM users WHERE id = $1", [id]);
    const target = targetResult.rows[0];
    if (!target) throw new HttpError(404, "User not found.");
    if (!isActive && String(target.id) === String(req.user.id)) {
      throw new HttpError(400, "You cannot deactivate your own account.");
    }
    if (!isActive && target.role === "admin" && target.is_active) {
      const result = await pool.query("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = TRUE");
      if (Number(result.rows[0].count) <= 1) {
        throw new HttpError(400, "At least one active administrator must remain.");
      }
    }
    await pool.query("UPDATE users SET is_active = $1 WHERE id = $2", [isActive, id]);
    res.json({ message: "User status updated." });
  });

  app.delete("/api/admin/users/:id", requireCsrf, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, "Invalid user.");
    const targetResult = await pool.query("SELECT id, role, is_active FROM users WHERE id = $1", [id]);
    const target = targetResult.rows[0];
    if (!target) throw new HttpError(404, "User not found.");
    if (String(target.id) === String(req.user.id)) throw new HttpError(400, "You cannot delete your own account.");
    if (target.role === "admin" && target.is_active) {
      const result = await pool.query("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = TRUE");
      if (Number(result.rows[0].count) <= 1) {
        throw new HttpError(400, "At least one active administrator must remain.");
      }
    }
    await pool.query("DELETE FROM users WHERE id = $1", [id]);
    res.json({ message: "User deleted." });
  });

  app.use("/api", (req, res) => res.status(404).json({ error: "API route not found." }));
  app.use(express.static(PUBLIC_DIR, { dotfiles: "deny", index: "index.html" }));

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    if (error.type === "entity.parse.failed" || error.type === "entity.too.large") {
      return res.status(error.status || 400).json({ error: "The request body is invalid or too large." });
    }
    console.error(error);
    res.status(500).json({ error: "Something went wrong. Please try again." });
  });

  return app;
}

const app = createApp(defaultPool);

function requireDatabasePool() {
  if (!DATABASE_URL) throw new Error("Set DATABASE_URL to a persistent PostgreSQL database before starting.");
  return defaultPool || new Pool({ connectionString: DATABASE_URL, max: 5, connectionTimeoutMillis: 10000 });
}

async function promptLine(question) {
  const prompts = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await prompts.question(question)).trim();
  } finally {
    prompts.close();
  }
}

async function promptHidden(question) {
  if (typeof process.env.ADMIN_PASSWORD === "string" && process.env.ADMIN_PASSWORD) {
    const password = process.env.ADMIN_PASSWORD;
    delete process.env.ADMIN_PASSWORD;
    return password;
  }
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
    throw new Error("Run admin setup in an interactive terminal or provide ADMIN_PASSWORD only for this command.");
  }
  const stdin = process.stdin;
  const stdout = process.stdout;
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  return new Promise((resolve, reject) => {
    let password = "";
    const finish = (error) => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdout.write("\n");
      if (error) reject(error);
      else resolve(password);
    };
    const onData = (chunk) => {
      const value = chunk.toString("utf8");
      if (value === "\u0003") return finish(new Error("Admin setup cancelled."));
      if (value === "\r" || value === "\n") return finish();
      if (value === "\u007f" || value === "\b") {
        password = password.slice(0, -1);
        return;
      }
      password += value;
    };
    stdin.on("data", onData);
  });
}

async function runAdminCommand(command) {
  const pool = requireDatabasePool();
  try {
    await initializeDatabase(pool);
    if (command === "create-admin") {
      const email = normalizeEmail(process.argv[3] || await promptLine("Administrator email: "));
      const name = process.argv[4] || await promptLine("Administrator name: ");
      const password = await promptHidden("Administrator password (8+ characters, upper/lowercase, number and symbol): ");
      await createAdminAccount(pool, email, name, password);
      console.log(`Administrator account created for ${email}.`);
    } else {
      const email = normalizeEmail(process.argv[3] || await promptLine("Administrator email: "));
      const password = await promptHidden("New administrator password (8+ characters, upper/lowercase, number and symbol): ");
      await setAdminPasswordForAccount(pool, email, password);
      console.log(`Administrator password updated for ${email}.`);
    }
  } finally {
    await pool.end();
  }
}

async function startServer() {
  const pool = requireDatabasePool();
  await initializeDatabase(pool);
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, () => {
    console.log(`Prime Tech Solution is available at http://localhost:${port}`);
    console.log("Using PostgreSQL database configured by DATABASE_URL.");
  });
  const shutdown = () => {
    server.close(() => {
      pool.end().then(() => process.exit(0)).catch((error) => {
        console.error(error);
        process.exitCode = 1;
      });
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (require.main === module) {
  const command = process.argv[2];
  const action = command === "create-admin" || command === "set-admin-password"
    ? runAdminCommand(command)
    : startServer();
  action.catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
    if (defaultPool) defaultPool.end().catch((poolError) => console.error(poolError));
  });
}

module.exports = app;
module.exports.createApp = createApp;
module.exports.createAdminAccount = createAdminAccount;
module.exports.initializeDatabase = initializeDatabase;
module.exports.setAdminPasswordForAccount = setAdminPasswordForAccount;
