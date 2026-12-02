const serviceId = new URLSearchParams(window.location.search).get("service");
const service = window.SERVICE_DETAILS[serviceId];

if (!service) {
  document.querySelector("#service-not-found").hidden = false;
} else {
  const serviceTitle = document.querySelector("#service-title");
  serviceTitle.textContent = service.title;
  document.title = `${service.title} | Prime Tech Solution`;
  document.querySelector('meta[name="description"]').content = service.description;
  document.querySelector("#service-breadcrumb-title").textContent = service.title;
  document.querySelector("#service-description").textContent = service.description;
  document.querySelector("#service-heading-title").textContent = service.title;
  document.querySelector("#why-service-title").textContent = service.title;
  document.querySelectorAll("[data-service-focus]").forEach((element) => {
    element.textContent = service.title.toLowerCase();
  });

  const offeringGrid = document.querySelector("#service-offering-grid");
  service.deliverables.forEach((deliverable, index) => {
    const card = document.createElement("article");
    card.className = "service-offering-card";

    const number = document.createElement("span");
    number.className = "service-offering-number";
    number.textContent = String(index + 1).padStart(2, "0");

    const heading = document.createElement("h3");
    heading.textContent = deliverable;

    const description = document.createElement("p");
    description.textContent = service.offeringDescriptions[index];

    card.append(number, heading, description);
    offeringGrid.append(card);
  });

  document.querySelector("#service-page-content").hidden = false;
  document.querySelector("#service-offerings").hidden = false;
  document.querySelector("#service-process").hidden = false;
  document.querySelector("#service-why").hidden = false;
  document.querySelector("#service-cta").hidden = false;
}
