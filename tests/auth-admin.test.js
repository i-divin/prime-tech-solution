const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { once } = require("node:events");
const { newDb } = require("pg-mem");
process.env.NODE_ENV = "test";
const {
  createAdminAccount,
  createApp,
  initializeDatabase,
  setAdminPasswordForAccount,
} = require("../server");

const adminEmail = "admin@example.test";
const adminPassword = "Admin-Access-Password-1";
const customerEmail = "customer@example.test";
const customerPassword = "Abcd123!";
let pool;
let server;
let baseUrl;

function createClient() {
  let cookie = "";
  return {
    async request(route, options = {}) {
      const headers = new Headers(options.headers || {});
      if (cookie) headers.set("Cookie", cookie);
      const response = await fetch(`${baseUrl}${route}`, { ...options, headers });
      const setCookies = response.headers.getSetCookie();
      if (setCookies.length) cookie = setCookies[setCookies.length - 1].split(";")[0];
      return response;
    },
  };
}

async function responseJson(response) {
  return response.json();
}

before(async () => {
  const memoryDb = newDb({ autoCreateForeignKeyIndices: true });
  const { Pool: TestPool } = memoryDb.adapters.createPg();
  pool = new TestPool();
  await initializeDatabase(pool);
  await createAdminAccount(pool, adminEmail, "Test Administrator", adminPassword);

  const app = createApp(pool);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  if (pool) await pool.end();
});

test("auth, inquiries, admin management, legal pages, and portable PostgreSQL storage work", async () => {
  const customer = createClient();
  const csrfResponse = await customer.request("/api/csrf");
  const csrf = (await responseJson(csrfResponse)).csrfToken;
  assert.equal(csrfResponse.headers.get("cache-control"), "no-store");

  const crossOrigin = await customer.request("/api/csrf", {
    headers: { Origin: "https://untrusted.example" },
  });
  assert.equal(crossOrigin.status, 403);

  const invalidCsrf = await customer.request("/api/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": "invalid" },
    body: JSON.stringify({ name: "Test Customer", email: customerEmail, password: customerPassword }),
  });
  assert.equal(invalidCsrf.status, 403);

  const weakSignup = await customer.request("/api/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
    body: JSON.stringify({ name: "Test Customer", email: customerEmail, password: "short" }),
  });
  assert.equal(weakSignup.status, 400);

  for (const [email, password] of [
    ["no-symbol@example.test", "Abcd1234"],
    ["no-uppercase@example.test", "abcd123!"],
    ["no-lowercase@example.test", "ABCD123!"],
    ["no-number@example.test", "Abcdefg!"],
  ]) {
    const weakCompositionSignup = await customer.request("/api/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({ name: "Test Customer", email, password }),
    });
    assert.equal(weakCompositionSignup.status, 400);
  }

  const signupResponse = await customer.request("/api/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
    body: JSON.stringify({ name: "Test Customer", email: customerEmail, password: customerPassword, role: "admin" }),
  });
  assert.equal(signupResponse.status, 201);
  const signup = await responseJson(signupResponse);
  assert.equal(signup.user.role, "customer");
  assert.equal((await customer.request("/server.js")).status, 404);
  assert.equal((await responseJson(await customer.request("/api/me"))).user.email, customerEmail);

  const adminPortalOnCustomerAccount = createClient();
  const adminPortalCsrf = (await responseJson(await adminPortalOnCustomerAccount.request("/api/csrf"))).csrfToken;
  const customerOnAdminPortal = await adminPortalOnCustomerAccount.request("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": adminPortalCsrf },
    body: JSON.stringify({ email: customerEmail, password: customerPassword }),
  });
  assert.equal(customerOnAdminPortal.status, 401);

  const customerPortalOnAdminAccount = createClient();
  const customerPortalCsrf = (await responseJson(await customerPortalOnAdminAccount.request("/api/csrf"))).csrfToken;
  const adminOnCustomerPortal = await customerPortalOnAdminAccount.request("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": customerPortalCsrf },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  assert.equal(adminOnCustomerPortal.status, 401);

  const customerSignInPage = await fetch(`${baseUrl}/signin.html`);
  assert.equal(customerSignInPage.status, 200);
  const customerSignInHtml = await customerSignInPage.text();
  assert.match(customerSignInHtml, /href="admin-login\.html"/);
  assert.match(customerSignInHtml, /action="\/api\/login"/);
  const adminSignInPage = await fetch(`${baseUrl}/admin-login.html`);
  assert.equal(adminSignInPage.status, 200);
  assert.match(await adminSignInPage.text(), /action="\/api\/admin\/login"/);

  const homepage = await fetch(`${baseUrl}/index.html`);
  const homepageHtml = await homepage.text();
  assert.match(homepageHtml, /href="privacy\.html">Privacy/);
  assert.match(homepageHtml, /href="terms\.html">Terms/);
  const privacyPage = await fetch(`${baseUrl}/privacy.html`);
  assert.equal(privacyPage.status, 200);
  assert.match(await privacyPage.text(), /Privacy <span>policy\.<\/span>/);
  const termsPage = await fetch(`${baseUrl}/terms.html`);
  assert.equal(termsPage.status, 200);
  assert.match(await termsPage.text(), /Terms of <span>use\.<\/span>/);

  await assert.rejects(
    setAdminPasswordForAccount(pool, adminEmail, "Aa1!xxx"),
    /Use at least 8 characters/,
  );
  const newAdminPassword = "Admin8!xyz";
  await setAdminPasswordForAccount(pool, adminEmail, newAdminPassword);

  const inquiryResponse = await customer.request("/api/inquiries", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": signup.csrfToken },
    body: JSON.stringify({
      name: "Test Customer",
      email: customerEmail,
      service: "Web Development",
      subject: "New website",
      message: "We need a responsive website for our company.",
    }),
  });
  assert.equal(inquiryResponse.status, 201);

  const deniedAdminPage = await customer.request("/api/admin/inquiries");
  assert.equal(deniedAdminPage.status, 403);

  const admin = createClient();
  const adminCsrf = (await responseJson(await admin.request("/api/csrf"))).csrfToken;
  const loginResponse = await admin.request("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": adminCsrf },
    body: JSON.stringify({ email: adminEmail, password: newAdminPassword }),
  });
  assert.equal(loginResponse.status, 200);
  const login = await responseJson(loginResponse);
  assert.equal(login.user.role, "admin");

  const selfDisable = await admin.request(`/api/admin/users/${login.user.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": login.csrfToken },
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(selfDisable.status, 400);
  const selfDelete = await admin.request(`/api/admin/users/${login.user.id}`, {
    method: "DELETE",
    headers: { "X-CSRF-Token": login.csrfToken },
  });
  assert.equal(selfDelete.status, 400);

  const inquiriesResponse = await admin.request("/api/admin/inquiries");
  assert.equal(inquiriesResponse.status, 200);
  const { inquiries } = await responseJson(inquiriesResponse);
  assert.equal(inquiries.length, 1);
  assert.equal(inquiries[0].email, customerEmail);

  const updateResponse = await admin.request(`/api/admin/inquiries/${inquiries[0].id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": login.csrfToken },
    body: JSON.stringify({ status: "reviewing" }),
  });
  assert.equal(updateResponse.status, 200);

  const usersResponse = await admin.request("/api/admin/users");
  const { users } = await responseJson(usersResponse);
  const customerUser = users.find((user) => user.email === customerEmail);
  assert.ok(customerUser);
  assert.equal("password_hash" in customerUser, false);

  const disableResponse = await admin.request(`/api/admin/users/${customerUser.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": login.csrfToken },
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(disableResponse.status, 200);
  assert.equal((await customer.request("/api/me")).status, 401);

  const savedUser = await pool.query("SELECT password_hash FROM users WHERE email = $1", [customerEmail]);
  assert.ok(savedUser.rows[0].password_hash.startsWith("$2"));
  assert.notEqual(savedUser.rows[0].password_hash, customerPassword);
});
