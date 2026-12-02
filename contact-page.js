const projectInquiryForm = document.querySelector("#project-inquiry-form");
const formStatus = document.querySelector("#form-status");
const submitButton = projectInquiryForm.querySelector('button[type="submit"]');

projectInquiryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!projectInquiryForm.reportValidity()) return;

  formStatus.textContent = "";
  formStatus.classList.remove("is-error", "is-success");
  submitButton.disabled = true;
  const formData = new FormData(projectInquiryForm);

  try {
    const csrfResponse = await fetch("/api/csrf", { credentials: "same-origin" });
    const csrfResult = await csrfResponse.json();
    if (!csrfResponse.ok) throw new Error(csrfResult.error || "Could not start a secure session.");

    const response = await fetch("/api/inquiries", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfResult.csrfToken,
      },
      body: JSON.stringify({
        name: formData.get("fullName"),
        email: formData.get("email"),
        phone: formData.get("phone"),
        company: formData.get("company"),
        service: formData.get("service"),
        subject: formData.get("subject"),
        message: formData.get("message"),
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "We could not submit your inquiry.");

    formStatus.textContent = result.message;
    formStatus.classList.add("is-success");
    projectInquiryForm.reset();
  } catch (error) {
    formStatus.textContent = error.message || "The server could not be reached. Please try again.";
    formStatus.classList.add("is-error");
  } finally {
    submitButton.disabled = false;
  }
});
