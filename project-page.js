const projectDetails = {
  "atlas-finance": {
    title: "Atlas Finance",
    category: "Fintech platform concept",
    description: "A finance platform concept designed to make account tools and key information easier to navigate across devices.",
    overview: "This concept focuses on clear product pathways, readable financial information, and a consistent experience from desktop to mobile.",
    highlights: [
      { title: "Clear product pathways", description: "Organize financial products and common actions so visitors can quickly understand where to go." },
      { title: "Useful account overview", description: "Present important account information in a structured layout that is easy to scan." },
      { title: "Responsive interface", description: "Keep navigation and key information accessible on both desktop and smaller screens." },
    ],
  },
  "move-daily": {
    title: "Move Daily",
    category: "Wellness app concept",
    description: "A mobile experience concept for making daily movement feel approachable through simple goals and helpful progress cues.",
    overview: "The concept brings routine planning, activity tracking, and gentle progress feedback together in a focused mobile experience.",
    highlights: [
      { title: "Simple daily planning", description: "Help people set manageable activity goals and understand what they can do today." },
      { title: "Progress at a glance", description: "Show activity history and milestones with clear, encouraging visual cues." },
      { title: "Comfortable mobile flows", description: "Make the main actions easy to reach and complete while on the move." },
    ],
  },
  "nexa-studio": {
    title: "Nexa Studio",
    category: "Brand identity concept",
    description: "A visual identity concept exploring a distinctive, flexible look for a contemporary creative studio.",
    overview: "This concept tests how a focused identity system can carry a consistent character across digital and printed materials.",
    highlights: [
      { title: "Distinctive visual direction", description: "Explore a recognizable tone that helps the studio stand apart in its category." },
      { title: "Flexible identity elements", description: "Build a visual toolkit that adapts to different layouts and communication needs." },
      { title: "Consistent brand use", description: "Apply the system coherently across social, web, and presentation materials." },
    ],
  },
  "forma-living": {
    title: "Forma Living",
    category: "E-commerce concept",
    description: "An online storefront concept focused on making homeware discovery and product selection feel clear and enjoyable.",
    overview: "The concept brings together product browsing, useful product information, and a straightforward path toward checkout.",
    highlights: [
      { title: "Easy product discovery", description: "Organize categories and product groupings so shoppers can find relevant items." },
      { title: "Helpful product details", description: "Give product photography and key information space to support confident choices." },
      { title: "Streamlined shopping flow", description: "Keep cart and checkout interactions simple and consistent on any device." },
    ],
  },
};

const projectId = new URLSearchParams(window.location.search).get("project");
const project = projectDetails[projectId];

if (!project) {
  document.querySelector("#project-not-found").hidden = false;
} else {
  document.title = `${project.title} | Prime Tech Solution`;
  document.querySelector('meta[name="description"]').content = project.description;
  document.querySelector("#project-title").textContent = project.title;
  document.querySelector("#project-breadcrumb-title").textContent = project.title;
  document.querySelector("#project-category").textContent = project.category;
  document.querySelector("#project-description").textContent = project.description;
  document.querySelector("#project-heading-title").textContent = project.title;
  document.querySelector("#project-overview").textContent = project.overview;

  const highlightGrid = document.querySelector("#project-highlight-grid");
  project.highlights.forEach((highlight, index) => {
    const card = document.createElement("article");
    card.className = "service-offering-card";

    const number = document.createElement("span");
    number.className = "service-offering-number";
    number.textContent = String(index + 1).padStart(2, "0");

    const heading = document.createElement("h3");
    heading.textContent = highlight.title;

    const description = document.createElement("p");
    description.textContent = highlight.description;

    card.append(number, heading, description);
    highlightGrid.append(card);
  });

  document.querySelector("#project-page-content").hidden = false;
  document.querySelector("#project-highlights").hidden = false;
  document.querySelector("#project-approach").hidden = false;
  document.querySelector("#project-cta").hidden = false;
}
