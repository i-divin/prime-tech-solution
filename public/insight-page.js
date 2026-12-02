const insightArticles = {
  "effortless-digital-experience": {
    title: "What makes a digital experience feel effortless?",
    category: "Strategy",
    readTime: "8 min read",
    description: "An effortless digital experience helps people understand where they are, what they can do, and what happens next.",
    sections: [
      {
        heading: "Start with the task, not the trend",
        paragraphs: [
          "A polished interface is only useful when it helps someone accomplish something. Start by identifying the audience, the reason they arrived, and the task they need to complete. That clarity gives every design and content decision a purpose.",
          "Map the main journeys from the user's point of view. If people arrive to compare options, make those options easy to find and understand before asking them to commit."
        ]
      },
      {
        heading: "Make the next step obvious",
        paragraphs: [
          "Clear labels, predictable navigation, and a visible hierarchy reduce the effort of figuring out what to do. Use familiar patterns where they help, and explain unfamiliar steps in plain language.",
          "Good experiences also set expectations. Show what information is needed, how long a process may take, and what happens after an action is completed."
        ]
      },
      {
        heading: "Remove friction across the whole journey",
        paragraphs: [
          "Friction can be a confusing form, an unexpected error, slow feedback, or a page that is difficult to use on a phone. Review the complete journey rather than polishing one screen in isolation.",
          "Make loading states, validation, and error messages useful. A person should be able to recover from a problem without losing their progress or guessing how to continue."
        ]
      },
      {
        heading: "Test with real tasks",
        paragraphs: [
          "Ask people to complete realistic tasks and observe where they hesitate. Combine those observations with analytics and support questions to find issues that are easy to miss in a design review.",
          "An experience feels effortless when the important steps are understandable, accessible, and reliable. Keep measuring those outcomes as the product changes."
        ]
      }
    ]
  },
  "ai-business-operations": {
    title: "How AI is changing modern business operations",
    category: "Technology",
    readTime: "6 min read",
    description: "AI can help teams handle repetitive work, but useful results depend on good process design, reliable data, and human oversight.",
    sections: [
      {
        heading: "Find a real operational bottleneck",
        paragraphs: [
          "The strongest starting point is a specific, recurring task that takes time away from higher-value work. Examples include classifying incoming requests, summarizing long documents, or preparing a first draft for a team member to review.",
          "Describe the current process before choosing a tool. Identify the inputs, the expected result, exceptions, and the people who will rely on the output."
        ]
      },
      {
        heading: "Keep people in control",
        paragraphs: [
          "Automation should support good decisions, not hide how they are made. Make it clear when AI has contributed, give staff a way to correct mistakes, and route sensitive or unusual cases to a person.",
          "For customer-facing tasks, design a simple path to human help. The right balance depends on the impact of an error and the confidence the system can reasonably provide."
        ]
      },
      {
        heading: "Treat data and security as core requirements",
        paragraphs: [
          "Before connecting a model to business information, review what data it can access, where that data is processed, and how long it is retained. Limit access to what the workflow actually needs.",
          "Set clear rules for sensitive information and test the system against realistic edge cases. Data quality and careful access controls are as important as model capability."
        ]
      },
      {
        heading: "Measure outcomes, not novelty",
        paragraphs: [
          "Choose a small set of measures before rollout: time saved, fewer repeated tasks, quality of completed work, or faster response to customers. Compare results with the existing process and include staff feedback.",
          "A successful AI workflow is dependable and useful over time. Start with a focused pilot, review its impact, and expand only when the evidence supports it."
        ]
      }
    ]
  },
  "memorable-brand": {
    title: "Building a brand that customers remember",
    category: "Design",
    readTime: "5 min read",
    description: "Memorable brands connect a clear promise with distinctive visual and verbal choices, then deliver that promise consistently.",
    sections: [
      {
        heading: "Find the idea at the center",
        paragraphs: [
          "A brand becomes easier to recognize when it knows what it stands for. Define who it serves, what it helps them achieve, and why that matters. A focused promise gives the team a useful guide for decisions.",
          "Look beyond broad claims that any competitor could make. The strongest positioning is specific enough to shape the experience, the language, and the priorities of the business."
        ]
      },
      {
        heading: "Build a distinctive visual and verbal language",
        paragraphs: [
          "A logo alone cannot carry a brand. Typography, color, imagery, layout, and tone of voice work together to create a recognizable character across different settings.",
          "Choose a small set of assets that can be used consistently and flexibly. A memorable system remains recognizable on a website, a social post, a proposal, or a product screen."
        ]
      },
      {
        heading: "Make consistency useful",
        paragraphs: [
          "Consistency does not mean making every message identical. It means customers can recognize the same values and level of care wherever they interact with the business.",
          "Give teams practical guidelines and examples they can apply. Clear rules for common situations make it easier to maintain quality without slowing down everyday work."
        ]
      },
      {
        heading: "Let the brand earn its reputation",
        paragraphs: [
          "People remember the experience behind the visuals. Keep the product, service, and customer communication aligned with the promise the brand makes.",
          "Review how the identity performs as the business grows. Preserve the elements that build recognition, and evolve the rest with a clear reason rather than changing simply for novelty."
        ]
      }
    ]
  }
};

const articleId = new URLSearchParams(window.location.search).get("article");
const insight = insightArticles[articleId];

if (!insight) {
  document.querySelector("#insight-not-found").hidden = false;
} else {
  document.title = `${insight.title} | Prime Tech Solution`;
  document.querySelector('meta[name="description"]').content = insight.description;
  document.querySelector("#insight-title").textContent = insight.title;
  document.querySelector("#insight-breadcrumb-title").textContent = insight.title;
  document.querySelector("#insight-category").textContent = insight.category;
  document.querySelector("#insight-read-time").textContent = insight.readTime;
  document.querySelector("#insight-standfirst").textContent = insight.description;

  const content = document.querySelector("#insight-content");
  insight.sections.forEach((section) => {
    const sectionElement = document.createElement("section");
    const heading = document.createElement("h2");
    heading.textContent = section.heading;
    sectionElement.append(heading);

    section.paragraphs.forEach((text) => {
      const paragraph = document.createElement("p");
      paragraph.textContent = text;
      sectionElement.append(paragraph);
    });

    content.append(sectionElement);
  });

  document.querySelector("#insight-article").hidden = false;
}
