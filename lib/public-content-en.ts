import { publicPages, type PublicPageContent } from "@/lib/public-content";

export type PublicPageKey = "data";

// English version of « Data en Afrique ». Photos and links stay those of lib/public-content.ts.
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
      { label: "See dashboards", href: "/services/donnees-et-tableaux-de-bord" },
      { label: "See the services", href: "/services" },
      { label: "Contact DTSC", href: "/contact" },
    ],
  },
};

export function getPublicPage(key: PublicPageKey, locale: "fr" | "en"): PublicPageContent {
  return locale === "en" ? publicPagesEn[key] : publicPages[key];
}
