const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline/promises");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const session = require("express-session");
const helmet = require("helmet");

const DUMMY_PASSWORD_HASH = bcrypt.hashSync("unmatched-account-password", 12);
const ROOT = __dirname;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(os.homedir(), ".prime-tech-solution"));
fs.mkdirSync(DATA_DIR, { recursive: true });
const relativeDataPath = path.relative(fs.realpathSync(ROOT), fs.realpathSync(DATA_DIR));
if (relativeDataPath === "" || (!relativeDataPath.startsWith(`..${path.sep}`) && relativeDataPath !== ".." && !path.isAbsolute(relativeDataPath))) {
  throw new Error("DATA_DIR must be outside the website folder.");
}

const database = new Database(path.join(DATA_DIR, "prime-tech-solution.sqlite"));
database.pragma("journal_mode = WAL");
database.pragma("foreign_keys = ON");
database.pragma("busy_timeout = 5000");
database.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS inquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    company TEXT,
    service TEXT NOT NULL,
    subject TEXT,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'contacted', 'closed')),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    expires INTEGER NOT NULL,
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS inquiries_created_at_idx ON inquiries(created_at);
  CREATE INDEX IF NOT EXISTS users_created_at_idx ON users(created_at);
`);

class SQLiteSessionStore extends session.Store {
  constructor(db) {
    super();
    this.db = db;
    this.getStatement = db.prepare("SELECT data FROM sessions WHERE sid = ? AND expires > ?");
    this.setStatement = db.prepare("INSERT INTO sessions (sid, expires, data) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET expires = excluded.expires, data = excluded.data");
    this.destroyStatement = db.prepare("DELETE FROM sessions WHERE sid = ?");
    this.touchStatement = db.prepare("UPDATE sessions SET expires = ? WHERE sid = ?");
    this.cleanupTimer = setInterval(() => {
      db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
    }, 60 * 60 * 1000).unref();
  }

  get(sid, callback) {
    try {
      const row = this.getStatement.get(sid, Date.now());
      callback(null, row ? JSON.parse(row.data) : null);
    } catch (error) {
      callback(error);
    }
  }

  set(sid, value, callback = () => {}) {
    try {
      const expiresAt = value.cookie && value.cookie.expires
        ? new Date(value.cookie.expires).getTime()
        : Date.now() + (value.cookie?.maxAge || 8 * 60 * 60 * 1000);
      this.setStatement.run(sid, expiresAt, JSON.stringify(value));
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  destroy(sid, callback = () => {}) {
    try {
      this.destroyStatement.run(sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  touch(sid, value, callback = () => {}) {
    try {
      const expiresAt = value.cookie && value.cookie.expires
        ? new Date(value.cookie.expires).getTime()
        : Date.now() + (value.cookie?.maxAge || 8 * 60 * 60 * 1000);
      this.touchStatement.run(expiresAt, sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }
}

const sessionSecret = process.env.SESSION_SECRET || (process.env.NODE_ENV === "production" ? "" : crypto.randomBytes(32).toString("hex"));
if (sessionSecret.length < 32) {
  throw new Error("Set SESSION_SECRET to a random value of at least 32 characters before running in production.");
}

const app = express();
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
app.use("/api", session({
  name: "pts.sid",
  secret: sessionSecret,
  store: new SQLiteSessionStore(database),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 8 * 60 * 60 * 1000,
  },
}));

const SERVICES = new Set([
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
const INQUIRY_STATUSES = new Set(["new", "reviewing", "contacted", "closed"]);
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 50 : 8,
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

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireSameOrigin(req, res, next) {
  const origin = req.get("origin");
  if (origin && origin !== `${req.protocol}://${req.get("host")}`) {
    return res.status(403).json({ error: "This request was not allowed." });
  }
  next();
}

function requireCsrf(req, res, next) {
  const expected = req.session.csrfToken;
  const supplied = req.get("x-csrf-token");
  if (typeof expected !== "string" || typeof supplied !== "string" ||
      !/^[a-f0-9]{64}$/.test(supplied) ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))) {
    return res.status(403).json({ error: "Your session expired. Refresh the page and try again." });
  }
  next();
}

function requireAuth(req, res, next) {
  const user = req.session.userId
    ? database.prepare("SELECT id, name, email, role, is_active FROM users WHERE id = ?").get(req.session.userId)
    : null;
  if (!user || !user.is_active) {
    return res.status(401).json({ error: "Please sign in to continue." });
  }
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Administrator access is required." });
    }
    next();
  });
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

app.use("/api", requireSameOrigin);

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
  try {
    const result = database.prepare(`
      INSERT INTO users (name, email, password_hash, role, created_at)
      VALUES (?, ?, ?, 'customer', ?)
    `).run(name, email, passwordHash, new Date().toISOString());
    await regenerateSession(req);
    req.session.userId = Number(result.lastInsertRowid);
    req.session.csrfToken = crypto.randomBytes(32).toString("hex");
    await saveSession(req);
    res.status(201).json({
      user: { id: Number(result.lastInsertRowid), name, email, role: "customer" },
      csrfToken: req.session.csrfToken,
    });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      throw new HttpError(409, "An account with that email already exists.");
    }
    throw error;
  }
});

async function loginForRole(req, res, expectedRole) {
  const email = normalizeEmail(req.body?.email);
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const user = isValidEmail(email)
    ? database.prepare("SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = ?").get(email)
    : null;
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

app.post("/api/inquiries", inquiryLimiter, requireCsrf, (req, res) => {
  const name = readText(req.body?.name, "Name", 120, { required: true });
  const email = normalizeEmail(req.body?.email);
  if (!isValidEmail(email)) throw new HttpError(400, "Enter a valid email address.");
  const phone = readText(req.body?.phone, "Phone", 80) || null;
  const company = readText(req.body?.company, "Company", 180) || null;
  const service = readText(req.body?.service, "Service", 100, { required: true });
  if (!SERVICES.has(service)) throw new HttpError(400, "Choose a valid service.");
  const subject = readText(req.body?.subject, "Subject", 200) || null;
  const message = readText(req.body?.message, "Project details", 10000, { required: true });
  const result = database.prepare(`
    INSERT INTO inquiries (user_id, name, email, phone, company, service, subject, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(req.session.userId || null, name, email, phone, company, service, subject, message, new Date().toISOString());
  res.status(201).json({ message: "Your inquiry has been received. Our team will be in touch.", id: result.lastInsertRowid });
});

app.get("/api/admin/inquiries", requireAdmin, (req, res) => {
  const inquiries = database.prepare(`
    SELECT id, user_id, name, email, phone, company, service, subject, message, status, created_at
    FROM inquiries ORDER BY created_at DESC LIMIT 500
  `).all();
  res.json({ inquiries });
});

app.patch("/api/admin/inquiries/:id", requireCsrf, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status;
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, "Invalid inquiry.");
  if (!INQUIRY_STATUSES.has(status)) throw new HttpError(400, "Choose a valid inquiry status.");
  const result = database.prepare("UPDATE inquiries SET status = ? WHERE id = ?").run(status, id);
  if (!result.changes) throw new HttpError(404, "Inquiry not found.");
  res.json({ message: "Inquiry status updated." });
});

app.delete("/api/admin/inquiries/:id", requireCsrf, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, "Invalid inquiry.");
  const result = database.prepare("DELETE FROM inquiries WHERE id = ?").run(id);
  if (!result.changes) throw new HttpError(404, "Inquiry not found.");
  res.json({ message: "Inquiry deleted." });
});

app.get("/api/admin/users", requireAdmin, (req, res) => {
  const users = database.prepare(`
    SELECT id, name, email, role, is_active, created_at FROM users ORDER BY created_at DESC LIMIT 1000
  `).all();
  res.json({ users });
});

app.patch("/api/admin/users/:id", requireCsrf, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { isActive } = req.body || {};
  if (!Number.isSafeInteger(id) || id < 1 || typeof isActive !== "boolean") {
    throw new HttpError(400, "Choose a valid user status.");
  }
  const target = database.prepare("SELECT id, role, is_active FROM users WHERE id = ?").get(id);
  if (!target) throw new HttpError(404, "User not found.");
  if (!isActive && target.id === req.user.id) throw new HttpError(400, "You cannot deactivate your own account.");
  if (!isActive && target.role === "admin" && target.is_active) {
    const activeAdmins = database.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1").get().count;
    if (activeAdmins <= 1) throw new HttpError(400, "At least one active administrator must remain.");
  }
  database.prepare("UPDATE users SET is_active = ? WHERE id = ?").run(isActive ? 1 : 0, id);
  res.json({ message: "User status updated." });
});

app.delete("/api/admin/users/:id", requireCsrf, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, "Invalid user.");
  const target = database.prepare("SELECT id, role, is_active FROM users WHERE id = ?").get(id);
  if (!target) throw new HttpError(404, "User not found.");
  if (target.id === req.user.id) throw new HttpError(400, "You cannot delete your own account.");
  if (target.role === "admin" && target.is_active) {
    const activeAdmins = database.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1").get().count;
    if (activeAdmins <= 1) throw new HttpError(400, "At least one active administrator must remain.");
  }
  database.prepare("DELETE FROM users WHERE id = ?").run(id);
  res.json({ message: "User deleted." });
});

app.use("/api", (req, res) => res.status(404).json({ error: "API route not found." }));

app.use((req, res, next) => {
  if (["/server.js", "/package.json", "/package-lock.json", "/README.md", "/.gitignore"].includes(req.path) ||
      req.path.startsWith("/node_modules/") || req.path.startsWith("/tests/")) {
    return res.sendStatus(404);
  }
  next();
});
app.use(express.static(ROOT, { dotfiles: "deny", index: "index.html" }));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  if (error.type === "entity.parse.failed" || error.type === "entity.too.large") {
    return res.status(error.status || 400).json({ error: "The request body is invalid or too large." });
  }
  console.error(error);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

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

async function createAdmin() {
  const email = normalizeEmail(process.argv[3] || await promptLine("Administrator email: "));
  const name = (process.argv[4] || await promptLine("Administrator name: ")).trim();
  if (!isValidEmail(email)) throw new Error("Enter a valid administrator email address.");
  if (!name || name.length > 120) throw new Error("Administrator name must be between 1 and 120 characters.");
  if (database.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
    throw new Error("An account with that email already exists.");
  }
  const password = await promptHidden("Administrator password (8+ characters, upper/lowercase, number and symbol): ");
  readAdminPassword(password);
  const passwordHash = await bcrypt.hash(password, 12);
  database.prepare(`
    INSERT INTO users (name, email, password_hash, role, created_at)
    VALUES (?, ?, ?, 'admin', ?)
  `).run(name, email, passwordHash, new Date().toISOString());
  console.log(`Administrator account created for ${email}.`);
}

async function setAdminPassword() {
  const email = normalizeEmail(process.argv[3] || await promptLine("Administrator email: "));
  if (!isValidEmail(email)) throw new Error("Enter a valid administrator email address.");
  const admin = database.prepare("SELECT id FROM users WHERE email = ? AND role = 'admin'").get(email);
  if (!admin) throw new Error("No administrator account was found with that email.");
  const password = await promptHidden("New administrator password (8+ characters, upper/lowercase, number and symbol): ");
  readAdminPassword(password);
  const passwordHash = await bcrypt.hash(password, 12);
  database.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, admin.id);
  console.log(`Administrator password updated for ${email}.`);
}

if (process.argv[2] === "create-admin" || process.argv[2] === "set-admin-password") {
  const setup = process.argv[2] === "create-admin" ? createAdmin : setAdminPassword;
  setup().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  }).finally(() => database.close());
} else {
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, () => {
    console.log(`Prime Tech Solution is available at http://localhost:${port}`);
    console.log(`SQLite database: ${path.join(DATA_DIR, "prime-tech-solution.sqlite")}`);
  });
  const shutdown = () => {
    server.close(() => {
      database.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
