const nav = document.querySelector(".nav");
const moreButton = document.querySelector(".more-button");
const moreMenu = document.querySelector("#more-menu");
const themeToggle = document.querySelector(".theme-toggle");

async function initializeAuthNavigation() {
  const headerActions = document.querySelector(".header-actions");
  const signInLink = headerActions?.querySelector(".sign-in");
  const signUpLink = headerActions?.querySelector(".sign-up");
  if (!headerActions || !signInLink || !signUpLink) return;

  try {
    const response = await fetch("/api/me", { credentials: "same-origin" });
    if (response.status === 401) return;
    const result = await response.json();
    if (!response.ok || !result.user) {
      throw new Error(result.error || "Could not check your account session.");
    }

    signInLink.hidden = true;
    signUpLink.hidden = true;

    const greeting = document.createElement("span");
    greeting.className = "auth-nav-greeting";
    greeting.textContent = `Hi, ${result.user.name}`;
    greeting.title = `Signed in as ${result.user.name}`;
    headerActions.append(greeting);

    if (result.user.role === "admin") {
      const dashboardLink = document.createElement("a");
      dashboardLink.className = "auth-nav-dashboard";
      dashboardLink.href = "admin.html";
      dashboardLink.textContent = "Admin dashboard";
      headerActions.append(dashboardLink);
    }

    const signOutButton = document.createElement("button");
    signOutButton.className = "auth-nav-signout";
    signOutButton.type = "button";
    signOutButton.textContent = "Sign out";
    signOutButton.addEventListener("click", async () => {
      signOutButton.disabled = true;
      try {
        const csrfResponse = await fetch("/api/csrf", { credentials: "same-origin" });
        const csrfResult = await csrfResponse.json();
        if (!csrfResponse.ok) throw new Error(csrfResult.error || "Could not sign out.");
        const logoutResponse = await fetch("/api/logout", {
          method: "POST",
          credentials: "same-origin",
          headers: { "X-CSRF-Token": csrfResult.csrfToken },
        });
        const logoutResult = await logoutResponse.json();
        if (!logoutResponse.ok) throw new Error(logoutResult.error || "Could not sign out.");
        window.location.reload();
      } catch (error) {
        signOutButton.disabled = false;
        const status = headerActions.querySelector(".auth-nav-status") || document.createElement("span");
        status.className = "auth-nav-status";
        status.setAttribute("role", "status");
        status.textContent = error.message || "Could not sign out. Please try again.";
        headerActions.append(status);
      }
    });
    headerActions.append(signOutButton);
  } catch (error) {
    const status = document.createElement("span");
    status.className = "auth-nav-status";
    status.setAttribute("role", "status");
    status.textContent = "Account status unavailable";
    status.title = error.message || "Could not check your account session.";
    headerActions.append(status);
  }
}

initializeAuthNavigation();

moreButton.addEventListener("click", () => {
  const isOpen = moreButton.getAttribute("aria-expanded") !== "true";
  moreButton.setAttribute("aria-expanded", String(isOpen));
  moreMenu.hidden = !isOpen;
});

nav.querySelectorAll(".nav-dropdown-menu a").forEach((link) => {
  link.addEventListener("click", () => {
    moreButton.setAttribute("aria-expanded", "false");
    moreMenu.hidden = true;
  });
});

document.addEventListener("click", (event) => {
  if (!nav.contains(event.target)) {
    moreButton.setAttribute("aria-expanded", "false");
    moreMenu.hidden = true;
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    moreButton.setAttribute("aria-expanded", "false");
    moreMenu.hidden = true;
  }
});

themeToggle.addEventListener("click", () => {
  const isDark = document.body.classList.toggle("dark-theme");
  themeToggle.setAttribute("aria-pressed", String(isDark));
  themeToggle.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
  themeToggle.firstElementChild.textContent = isDark ? "☀" : "☾";
});

document.querySelectorAll(".faq-list details").forEach((detail) => {
  detail.addEventListener("toggle", () => {
    if (!detail.open) return;
    document.querySelectorAll(".faq-list details").forEach((other) => {
      if (other !== detail) other.open = false;
    });
  });
});

const serviceDetails = {
  "web-development": {
    title: "Web Development",
    description: "We create responsive, accessible websites shaped around your business goals and customer needs, from first concept through launch.",
    deliverables: ["Custom website design and development", "Responsive layouts for mobile, tablet, and desktop", "Testing, launch, and technical guidance"],
    offeringDescriptions: ["Purpose-built pages and features aligned with your brand, audience, and business requirements.", "Layouts and interactions designed to work comfortably across common screen sizes.", "Quality checks, deployment support, and guidance for running your new site."],
  },
  "mobile-app-development": {
    title: "Mobile App Development",
    description: "We design and build mobile applications that make useful, everyday tasks feel simple on iOS and Android.",
    deliverables: ["Product planning and interface design", "Native or cross-platform app development", "Testing, release support, and improvements"],
    offeringDescriptions: ["We clarify app goals, user journeys, and a practical feature set before implementation.", "We build a smooth mobile experience for your chosen platform or cross-platform needs.", "We help validate the app and prepare it for release, then refine it as needs evolve."],
  },
  "graphic-design": {
    title: "Graphic Design",
    description: "We make clear, consistent visual assets that help your brand communicate with confidence across print and digital channels.",
    deliverables: ["Marketing and campaign graphics", "Print-ready materials and layouts", "Reusable visual assets for digital channels"],
    offeringDescriptions: ["Visuals for launches, promotions, and everyday communication, tailored to your campaign.", "Polished layouts prepared for the intended print formats and production requirements.", "A consistent collection of digital graphics that your team can use across channels."],
  },
  "ui-ux-design": {
    title: "UI/UX Design",
    description: "We make digital products easier to understand and use by combining user-focused research, clear structure, and polished interfaces.",
    deliverables: ["User flows and information architecture", "Wireframes and interactive prototypes", "Interface design and usability refinement"],
    offeringDescriptions: ["We map key tasks and organize content so people can find their way through the product.", "We turn early concepts into testable layouts and clickable product journeys.", "We refine interface details using feedback, usability checks, and accessibility considerations."],
  },
  seo: {
    title: "SEO Services",
    description: "We improve your website's search visibility with practical, sustainable optimization focused on the people looking for your services.",
    deliverables: ["Technical and on-page SEO review", "Keyword and content recommendations", "Search performance monitoring and guidance"],
    offeringDescriptions: ["We identify technical and page-level improvements that help search engines understand your site.", "We plan useful topics and page updates around the language your customers search for.", "We review search trends and performance to prioritize ongoing improvements."],
  },
  "digital-marketing": {
    title: "Digital Marketing",
    description: "We plan and deliver digital campaigns that connect your business with the right audiences and support measurable growth.",
    deliverables: ["Campaign strategy and channel planning", "Ad and content campaign setup", "Performance reporting and optimization"],
    offeringDescriptions: ["We select campaign goals and channels based on your audience, budget, and desired outcomes.", "We prepare campaign assets and tracking so activity can be measured consistently.", "We use results to refine targeting, creative, and spend over time."],
  },
  "e-commerce": {
    title: "E-Commerce Development",
    description: "We build online stores that make it easier for customers to discover products, check out securely, and return to shop again.",
    deliverables: ["Storefront design and product setup", "Secure checkout and payment integration", "Order management and mobile-ready shopping"],
    offeringDescriptions: ["We organize products and storefront pages to make browsing and discovery straightforward.", "We connect suitable payment options and create a checkout flow designed for trust and clarity.", "We configure order workflows and make the shopping experience work across devices."],
  },
  "social-media-management": {
    title: "Social Media Management",
    description: "We help your brand show up consistently on social platforms with thoughtful planning, useful content, and ongoing management.",
    deliverables: ["Platform and content planning", "Post creation and publishing support", "Engagement and performance reviews"],
    offeringDescriptions: ["We choose relevant platforms and set a realistic publishing rhythm for your audience.", "We prepare channel-ready content and help coordinate a consistent publishing schedule.", "We review engagement and reach to shape future content decisions."],
  },
  "cloud-solutions": {
    title: "Cloud Solutions",
    description: "We help teams use reliable cloud infrastructure to host services, manage data, and scale their technology as needs change.",
    deliverables: ["Cloud architecture and migration planning", "Deployment and infrastructure setup", "Reliability, access, and cost recommendations"],
    offeringDescriptions: ["We assess your current systems and plan an appropriate hosting or migration path.", "We configure deployment environments to support your applications and team workflows.", "We identify ways to improve availability, access controls, and resource efficiency."],
  },
  cybersecurity: {
    title: "Cybersecurity Services",
    description: "We strengthen your digital environment by identifying common risks and putting practical protections in place for systems and data.",
    deliverables: ["Security posture and configuration review", "Risk-reduction recommendations", "Ongoing security and awareness guidance"],
    offeringDescriptions: ["We review key systems and settings to help surface potential areas of exposure.", "We prioritize actionable safeguards that fit your business and technical environment.", "We support better security habits with maintenance and practical guidance."],
  },
  "maintenance-support": {
    title: "Maintenance & Support",
    description: "We keep your website and digital systems healthy after launch with timely updates, monitoring, and technical assistance.",
    deliverables: ["Software updates and routine maintenance", "Availability and issue monitoring", "Troubleshooting and support"],
    offeringDescriptions: ["We help keep dependencies and platform components maintained and up to date.", "We monitor essential service health and help identify issues that need attention.", "We investigate reported problems and guide your team toward a reliable resolution."],
  },
  "performance-optimization": {
    title: "Performance Optimization",
    description: "We find and address bottlenecks that slow down your website or application, improving speed and the experience for users.",
    deliverables: ["Performance and loading-time assessment", "Code, asset, and configuration improvements", "Follow-up testing and recommendations"],
    offeringDescriptions: ["We measure how your pages or application behave and identify the biggest slowdowns.", "We improve resource delivery and configuration to reduce unnecessary waiting.", "We compare results after changes and recommend the next useful improvements."],
  },
  "email-marketing": {
    title: "Email Marketing Solutions",
    description: "We help you reach customers directly with relevant email campaigns and automated messages that support your business goals.",
    deliverables: ["Campaign planning and audience segmentation", "Email template and content design", "Automation setup and campaign reporting"],
    offeringDescriptions: ["We define campaign goals and organize audiences around relevant interests or actions.", "We create readable, branded email layouts suited to the message and audience.", "We set up useful automated journeys and review delivery and engagement results."],
  },
  "ai-machine-learning": {
    title: "AI & Machine Learning Solutions",
    description: "We identify useful AI and machine-learning opportunities and build practical solutions that fit your workflows and data.",
    deliverables: ["Use-case discovery and feasibility planning", "AI-powered tools or workflow prototypes", "Integration, evaluation, and iteration"],
    offeringDescriptions: ["We assess candidate use cases, data readiness, and practical constraints before committing to a build.", "We prototype a focused assistant, classifier, or workflow automation for evaluation.", "We connect the solution to appropriate systems and refine it based on observed results."],
  },
  "motion-video": {
    title: "Motion Graphics & Video Editing",
    description: "We turn ideas into engaging video content with purposeful motion, clear storytelling, and visuals suited to your audience.",
    deliverables: ["Motion graphics and animated explainers", "Video editing and post-production", "Social and campaign-ready exports"],
    offeringDescriptions: ["We develop animated visuals that make a product, service, or message easier to follow.", "We shape footage with pacing, transitions, sound, and finishing touches.", "We prepare versions for campaign placements and the formats your channels require."],
  },
  "custom-software": {
    title: "Custom Software Development",
    description: "We build software around the way your organization works when off-the-shelf tools do not meet your needs.",
    deliverables: ["Requirements and solution planning", "Custom application development", "Testing, deployment, and technical handover"],
    offeringDescriptions: ["We turn business requirements into a clear scope and technical direction.", "We develop features around your workflows, users, and integration needs.", "We validate the application, deploy it, and provide documentation for your team."],
  },
  cms: {
    title: "Content Management Systems (CMS)",
    description: "We create content management solutions that let your team update and organize website content without relying on developers for every change.",
    deliverables: ["CMS selection or custom implementation", "Content structure and editor setup", "Training and ongoing technical support"],
    offeringDescriptions: ["We recommend or configure a platform that fits your publishing needs and technical context.", "We create useful content types and editing flows so updates stay consistent.", "We help editors get comfortable with the system and support its ongoing operation."],
  },
  "brand-strategy": {
    title: "Brand Strategy & Identity Design",
    description: "We help define what makes your brand distinct and translate that strategy into a consistent, recognizable visual identity.",
    deliverables: ["Brand positioning and strategy", "Logo, color, and typography system", "Brand guidelines and practical assets"],
    offeringDescriptions: ["We clarify your audience, positioning, and the attributes your brand should communicate.", "We create a visual system with a distinctive logo and considered typography and color.", "We document how to use your identity and prepare assets for everyday brand communication."],
  },
};
window.SERVICE_DETAILS = serviceDetails;

