const adminMessage = document.querySelector("#admin-message");
const inquiriesList = document.querySelector("#inquiries-list");
const usersList = document.querySelector("#users-list");
const statusOptions = [
  ["new", "New"],
  ["reviewing", "Reviewing"],
  ["contacted", "Contacted"],
  ["closed", "Closed"],
];
let csrfToken = "";
let currentAdminId = null;

function showAdminMessage(message, isError = false) {
  adminMessage.textContent = message;
  adminMessage.classList.toggle("is-error", isError);
  adminMessage.classList.toggle("is-success", Boolean(message) && !isError);
}

async function getCsrfToken() {
  const response = await fetch("/api/csrf", { credentials: "same-origin" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not start a secure session.");
  csrfToken = result.csrfToken;
  return csrfToken;
}

async function apiRequest(path, options = {}) {
  const method = options.method || "GET";
  const headers = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") {
    if (!csrfToken) await getCsrfToken();
    headers["X-CSRF-Token"] = csrfToken;
  }
  const response = await fetch(path, {
    ...options,
    method,
    credentials: "same-origin",
    headers: { ...headers, ...options.headers },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result;
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown date" : date.toLocaleString();
}

function renderInquiries(inquiries) {
  inquiriesList.replaceChildren();
  if (!inquiries.length) {
    const row = makeElement("tr");
    const cell = makeElement("td", "", "No project inquiries yet.");
    cell.colSpan = 5;
    row.append(cell);
    inquiriesList.append(row);
    return;
  }

  for (const inquiry of inquiries) {
    const row = makeElement("tr");
    row.append(makeElement("td", "admin-date", formatDate(inquiry.created_at)));

    const requestCell = makeElement("td", "admin-request");
    const details = makeElement("details");
    const summary = makeElement("summary", "", inquiry.service);
    const title = makeElement("strong", "", inquiry.subject || "Project inquiry");
    const message = makeElement("p", "", inquiry.message);
    details.append(summary, title, message);
    requestCell.append(details);
    row.append(requestCell);

    const contactCell = makeElement("td", "admin-contact");
    contactCell.append(
      makeElement("strong", "", inquiry.name),
      makeElement("a", "", inquiry.email),
    );
    contactCell.lastElementChild.href = `mailto:${inquiry.email}`;
    if (inquiry.phone) contactCell.append(makeElement("span", "", inquiry.phone));
    if (inquiry.company) contactCell.append(makeElement("span", "", inquiry.company));
    row.append(contactCell);

    const statusCell = makeElement("td");
    const select = makeElement("select", "admin-status-select");
    select.setAttribute("aria-label", `Status for inquiry from ${inquiry.name}`);
    for (const [value, label] of statusOptions) {
      const option = makeElement("option", "", label);
      option.value = value;
      option.selected = value === inquiry.status;
      select.append(option);
    }
    select.addEventListener("change", async () => {
      select.disabled = true;
      try {
        await apiRequest(`/api/admin/inquiries/${inquiry.id}`, {
          method: "PATCH",
          body: JSON.stringify({ status: select.value }),
        });
        showAdminMessage("Inquiry status updated.");
        await loadInquiries();
      } catch (error) {
        showAdminMessage(error.message, true);
        select.disabled = false;
      }
    });
    statusCell.append(select);
    row.append(statusCell);

    const actionCell = makeElement("td");
    const deleteButton = makeElement("button", "admin-action admin-delete", "Delete");
    deleteButton.type = "button";
    deleteButton.addEventListener("click", async () => {
      if (!window.confirm(`Delete the inquiry from ${inquiry.name}? This cannot be undone.`)) return;
      deleteButton.disabled = true;
      try {
        await apiRequest(`/api/admin/inquiries/${inquiry.id}`, { method: "DELETE" });
        showAdminMessage("Inquiry deleted.");
        await loadInquiries();
      } catch (error) {
        showAdminMessage(error.message, true);
        deleteButton.disabled = false;
      }
    });
    actionCell.append(deleteButton);
    row.append(actionCell);
    inquiriesList.append(row);
  }
}

function renderUsers(users) {
  usersList.replaceChildren();
  if (!users.length) {
    const row = makeElement("tr");
    const cell = makeElement("td", "", "No registered users yet.");
    cell.colSpan = 5;
    row.append(cell);
    usersList.append(row);
    return;
  }

  for (const user of users) {
    const row = makeElement("tr");
    const accountCell = makeElement("td", "admin-contact");
    accountCell.append(makeElement("strong", "", user.name), makeElement("span", "", user.email));
    row.append(accountCell, makeElement("td", "admin-date", formatDate(user.created_at)));
    row.append(makeElement("td", "admin-role", user.role === "admin" ? "Administrator" : "Customer"));
    row.append(makeElement("td", "", user.is_active ? "Active" : "Disabled"));

    const actions = makeElement("td", "admin-user-actions");
    const toggleButton = makeElement("button", "admin-action", user.is_active ? "Disable" : "Enable");
    toggleButton.type = "button";
    toggleButton.disabled = user.id === currentAdminId;
    toggleButton.title = user.id === currentAdminId ? "You cannot disable your own account." : "";
    toggleButton.addEventListener("click", async () => {
      toggleButton.disabled = true;
      try {
        await apiRequest(`/api/admin/users/${user.id}`, {
          method: "PATCH",
          body: JSON.stringify({ isActive: !Boolean(user.is_active) }),
        });
        showAdminMessage("User access updated.");
        await loadUsers();
      } catch (error) {
        showAdminMessage(error.message, true);
        toggleButton.disabled = false;
      }
    });

    const deleteButton = makeElement("button", "admin-action admin-delete", "Delete");
    deleteButton.type = "button";
    deleteButton.disabled = user.id === currentAdminId;
    deleteButton.addEventListener("click", async () => {
      if (!window.confirm(`Permanently delete the account for ${user.email}? This cannot be undone.`)) return;
      deleteButton.disabled = true;
      try {
        await apiRequest(`/api/admin/users/${user.id}`, { method: "DELETE" });
        showAdminMessage("User account deleted.");
        await loadUsers();
      } catch (error) {
        showAdminMessage(error.message, true);
        deleteButton.disabled = false;
      }
    });
    actions.append(toggleButton, deleteButton);
    row.append(actions);
    usersList.append(row);
  }
}

async function loadInquiries() {
  const { inquiries } = await apiRequest("/api/admin/inquiries");
  renderInquiries(inquiries);
  document.querySelector("#inquiry-count").textContent = String(inquiries.length);
  document.querySelector("#open-inquiry-count").textContent = String(inquiries.filter((item) => item.status !== "closed").length);
}

async function loadUsers() {
  const { users } = await apiRequest("/api/admin/users");
  renderUsers(users);
  document.querySelector("#user-count").textContent = String(users.length);
  document.querySelector("#active-user-count").textContent = String(users.filter((user) => Boolean(user.is_active)).length);
}

document.querySelector("#inquiries-tab").addEventListener("click", (event) => {
  event.currentTarget.setAttribute("aria-selected", "true");
  document.querySelector("#users-tab").setAttribute("aria-selected", "false");
  document.querySelector("#inquiries-panel").hidden = false;
  document.querySelector("#users-panel").hidden = true;
});

document.querySelector("#users-tab").addEventListener("click", (event) => {
  event.currentTarget.setAttribute("aria-selected", "true");
  document.querySelector("#inquiries-tab").setAttribute("aria-selected", "false");
  document.querySelector("#inquiries-panel").hidden = true;
  document.querySelector("#users-panel").hidden = false;
});

document.querySelector("#admin-logout").addEventListener("click", async (event) => {
  event.currentTarget.disabled = true;
  try {
    await apiRequest("/api/logout", { method: "POST" });
    window.location.assign("admin-login.html");
  } catch (error) {
    showAdminMessage(error.message, true);
    event.currentTarget.disabled = false;
  }
});

async function initializeAdmin() {
  try {
    await getCsrfToken();
    const response = await fetch("/api/me", { credentials: "same-origin" });
    if (response.status === 401) {
      window.location.replace("admin-login.html");
      return;
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not verify your account.");
    if (result.user.role !== "admin") {
      window.location.replace("index.html");
      return;
    }
    currentAdminId = result.user.id;
    document.querySelector("#admin-welcome").textContent = `Signed in as ${result.user.name} · ${result.user.email}`;
    await Promise.all([loadInquiries(), loadUsers()]);
  } catch (error) {
    showAdminMessage(error.message || "Could not load the dashboard.", true);
  }
}

initializeAdmin();
