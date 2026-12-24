import { publicPages, type PublicPageContent } from "@/lib/public-content";

export type PublicPageKey = "data" | "bi" | "ai";

// English version of the data, BI and AI pages. Photos and links stay those of lib/public-content.ts.
export const publicPagesEn: Record<PublicPageKey, PublicPageContent> = {
  data: {
    ...publicPages.data,
    eyebrow: "Data culture",
    title: "Data in Africa",
    intro: "Data is becoming a strategic asset for African businesses: it helps them understand customers, reduce waste, make decisions more reliable and build clearer governance.",
    narrative:
      "Many organizations already have useful information, but it stays scattered across files, conversations, disconnected tools and manual processes. DTSC helps leaders turn this raw material into usable indicators, concrete actions and more reliable decisions. In Kinshasa and across Africa, this approach matters especially for insurers, clinics, pharmacies and SMEs, where visibility over operations directly affects service quality, cost control and growth.",
    imageAlt: "Visual map of DTSC data flows",
    highlights: [
      { label: "Priority", value: "Structure" },
      { label: "Impact", value: "Decide" },
      { label: "Method", value: "Measure" },
    ],
    sections: [
      {
        heading: "Why data is becoming urgent",
        text: "The Data & BI service does not start with buying software: it starts with clarity about what the business wants to measure. An organization that does not track its sales, stock, lead times, customers, incidents or costs rigorously makes slow and often contradictory decisions. DTSC proposes a gradual approach: map the available data, identify the critical decisions, clean the priority sources, then build dashboards that teams can use.",
        bullets: ["Identify the data you already have", "Connect indicators to business decisions", "Reduce double entry and isolated files", "Set up regular, understandable follow-up"],
      },
      {
        heading: "What DTSC brings to leaders",
        text: "DTSC connects data-driven management to its 7 digital services, with a Data & BI focus on readable indicators: revenue, margins, customer satisfaction, operational activity, productivity, risks, anomalies and business opportunities. The firm also helps teams build their skills so that dashboards stay in use after the project.",
        bullets: ["Data & BI diagnosis", "Executive and operational KPIs", "Reporting tied to management", "Training for internal teams"],
      },
      {
        heading: "An approach suited to local realities",
        text: "In SMEs and service institutions, data can be incomplete, inconsistent or collected under very different conditions. DTSC therefore favors robust, understandable use cases that can grow. A first project can start with a structured file, a Power BI dashboard, a collection form or a simple web application, each attached to the right service.",
        bullets: ["Start with a priority use case", "Examples attached to services", "Documented business definitions", "Human support and continuous validation"],
      },
    ],
    faqs: [
      {
        question: "Why is data strategic in Africa?",
        answer: "Because many organizations already have useful but poorly structured information. Making it reliable helps them decide better, reduce losses and improve service quality.",
      },
      {
        question: "Do we need complex software to start?",
        answer: "No. A first project can start with a structured file, a clear definition of KPIs and a simple dashboard before moving to a fuller solution.",
      },
      {
        question: "Which industries can start quickly?",
        answer: "SMEs, clinics, pharmacies, insurers, NGOs and institutions can often start with reporting on activity, stock, sales, projects or customer relations.",
      },
    ],
    relatedLinks: [
      { label: "Learn more about BI & KPIs", href: "/bi-kpi" },
      { label: "See the services", href: "/services" },
      { label: "Contact DTSC", href: "/contact" },
    ],
  },
  bi: {
    ...publicPages.bi,
    eyebrow: "Management & performance",
    title: "BI, KPIs and reporting",
    intro: "A professional dashboard does more than display figures: it connects strategy, operations and daily decisions with reliable indicators.",
    narrative:
      "Business Intelligence helps leaders move beyond intuition and build a habit of regular follow-up. For DTSC, a good dashboard must answer three questions: what is happening, why is it happening, and what action should be taken. KPIs are not chosen to fill a screen but to inform a decision: reduce a cost, prioritize a branch, improve a service, detect an anomaly, follow a campaign or measure productivity.",
    imageAlt: "DTSC BI dashboard",
    highlights: [
      { label: "KPIs", value: "Actionable" },
      { label: "Reporting", value: "Automated" },
      { label: "Management", value: "Aligned" },
    ],
    sections: [
      {
        heading: "Build useful KPIs",
        text: "A useful KPI is understandable, measurable, reliable, updated at a known frequency and assigned to someone. DTSC formalizes definitions to avoid recurring debates about the numbers. For example, a sale, an active customer, a processed claim, a stockout or an invoiced consultation must mean the same thing to every team.",
        bullets: ["Business definition of each indicator", "Documented data source", "Known update frequency", "An owner for each KPI"],
      },
      {
        heading: "Priority use cases",
        text: "DTSC dashboards are examples of the Data & BI service. They can cover sales performance, cash flow, stock, fraud, marketing, productivity, medical management, customer tickets or project follow-up. Our approach is to create different views for executives, managers and operational teams, so that everyone gets the right level of detail.",
        bullets: ["Executive reporting for management", "Operational views for teams", "Alerts on anomalies and critical thresholds", "Trend tracking over time"],
      },
      {
        heading: "Governance and adoption",
        text: "BI often fails when teams do not understand the figures or do not trust the sources. DTSC builds in governance from the start: indicator dictionary, documentation, training, review routines and continuous improvement. The dashboard becomes a management tool, not just a technical deliverable.",
        bullets: ["KPI dictionary", "Training on reading dashboards", "Performance review routines", "Gradual maintenance and improvement"],
      },
    ],
    faqs: [
      {
        question: "What is the difference between data, KPIs, reporting and a dashboard?",
        answer: "Data is the raw information, a KPI is the indicator chosen to decide, reporting organizes regular follow-up, and a dashboard makes these indicators readable so you can act.",
      },
      {
        question: "How do you choose a good KPI?",
        answer: "A good KPI must be understandable, reliable, tied to a decision, updated at a known frequency and followed by a named owner.",
      },
      {
        question: "Do teams need training?",
        answer: "Yes. Managers and teams must be able to understand a dashboard for it to be useful. DTSC provides training on reading indicators when it helps adoption.",
      },
    ],
    relatedLinks: [
      { label: "See the services", href: "/services" },
      { label: "Explore the solutions", href: "/solutions" },
      { label: "See the projects", href: "/projets" },
      { label: "Contact DTSC", href: "/contact" },
    ],
  },
  ai: {
    ...publicPages.ai,
    eyebrow: "Responsible AI",
    title: "AI for business",
    intro: "Artificial intelligence becomes useful when it is tied to a clear business process, well-managed data and human approval for sensitive decisions.",
    narrative:
      "DTSC positions AI as one of its 7 official digital services. The DTSC chatbot illustrates this approach: it qualifies needs, rephrases requests, explains the services and recommends handing over to a person when a commercial, technical or strategic decision is needed. This philosophy avoids unrealistic promises and builds a relationship of trust with clients.",
    imageAlt: "DTSC AI interface for businesses",
    highlights: [
      { label: "Use", value: "Assisted" },
      { label: "Risk", value: "Controlled" },
      { label: "People", value: "In charge" },
    ],
    sections: [
      {
        heading: "Start with the business problem",
        text: "An AI use case must start with a precise business question: reduce response time, sort requests, detect anomalies, generate summaries, assist sales teams or automate documents intelligently. DTSC helps you choose the examples where the Artificial intelligence service brings a real gain without excessive complexity.",
        bullets: ["Automatic request qualification", "Document summaries and analysis", "Assisted customer support", "Decision support with human approval"],
      },
      {
        heading: "A document base with context",
        text: "The platform is designed to make gradual use of a DTSC document base. This lets the chatbot answer from approved documents: offers, procedures, FAQs, policies, training materials or technical documentation. The system must still stay under control: authorized content, respected permissions and protected sensitive information.",
        bullets: ["Internal document base", "Controlled semantic search", "Answers with sources", "Permissions by user role"],
      },
      {
        heading: "Responsibility, security and limits",
        text: "AI must not replace human decisions when a request involves a contract, a service, a critical diagnosis or a business strategy. DTSC provides tickets, handovers and team approval. This stance is essential to maintain quality, trust and compliance.",
        bullets: ["No automatic commercial promise", "Handover to a support ticket", "Usage logs", "Configurable message and token limits"],
      },
    ],
    faqs: [
      {
        question: "How do you tell useful AI from a gimmick?",
        answer: "Useful AI solves a precise business problem, uses controlled information, saves time and keeps human approval for sensitive decisions.",
      },
      {
        question: "Which first use cases are realistic?",
        answer: "Customer support, prospect qualification, document assistants, request summaries, anomaly analysis and smart automation of repetitive tasks are common starting points.",
      },
      {
        question: "How do you protect confidentiality?",
        answer: "DTSC recommends approved content, clear permissions, data separation and handover to a person when a request becomes contractual, strategic or sensitive.",
      },
    ],
    relatedLinks: [
      { label: "See the solutions", href: "/solutions" },
      { label: "See the services", href: "/services" },
      { label: "Contact DTSC", href: "/contact" },
    ],
  },
};

export function getPublicPage(key: PublicPageKey, locale: "fr" | "en"): PublicPageContent {
  return locale === "en" ? publicPagesEn[key] : publicPages[key];
}
