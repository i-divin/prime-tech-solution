const authForm = document.querySelector("#auth-form");
const authStatus = document.querySelector("#auth-status");
const authPage = document.body.dataset.authPage;
const authSubmit = authForm.querySelector('button[type="submit"]');

async function getCsrfToken() {
  const response = await fetch("/api/csrf", { credentials: "same-origin" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not start a secure session.");
  return result.csrfToken;
}

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  authStatus.textContent = "";
  authStatus.classList.remove("is-error", "is-success");

  const values = new FormData(authForm);
  if (authPage === "signup" && values.get("password") !== values.get("confirmPassword")) {
    authStatus.textContent = "The passwords do not match.";
    authStatus.classList.add("is-error");
    authForm.elements.confirmPassword.focus();
    return;
  }
  if (authPage === "signup") {
    const password = String(values.get("password") || "");
    const meetsRequirements = Array.from(password).length >= 8 &&
      new TextEncoder().encode(password).length <= 72 &&
      /[a-z]/.test(password) &&
      /[A-Z]/.test(password) &&
      /\d/.test(password) &&
      /[^A-Za-z0-9\s]/.test(password);
    if (!meetsRequirements) {
      authStatus.textContent = "Use at least 8 characters, including uppercase and lowercase letters, a number, and a symbol.";
      authStatus.classList.add("is-error");
      authForm.elements.password.focus();
      return;
    }
  }

  authSubmit.disabled = true;
  try {
    const csrfToken = await getCsrfToken();
    const endpoint = {
      signup: "/api/signup",
      signin: "/api/login",
      "admin-signin": "/api/admin/login",
    }[authPage];
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify({
        name: values.get("name"),
        email: values.get("email"),
        password: values.get("password"),
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "We could not complete your request.");
    authStatus.textContent = authPage === "signup"
      ? "Your account is ready. Taking you to the website…"
      : authPage === "admin-signin"
        ? "Administrator signed in. Opening the dashboard…"
        : "You’re signed in. Taking you to the website…";
    authStatus.classList.add("is-success");
    window.location.assign(authPage === "admin-signin" ? "admin.html" : "index.html");
  } catch (error) {
    authStatus.textContent = error.message || "The server could not be reached. Please try again.";
    authStatus.classList.add("is-error");
    authSubmit.disabled = false;
  }
});
