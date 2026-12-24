import { publicCompanyPagesEn } from "@/lib/public-site-company-en";
import { publicLongPages, serviceCards, solutionsCards, type PublicDeepDive, type PublicLongPage } from "@/lib/public-site";
import { withWording } from "@/lib/public-site-wording";

// English version of the Services and Solutions pages. Icons, anchors and links stay those of lib/public-site.ts;
// qa-public-english-content refuses a missing item or a different link.
const serviceDeepDivesEn: PublicDeepDive[] = [
  {
    id: "data-bi",
    title: "Data & BI",
    eyebrow: "Manage with figures you can trust",
    problem: "Decisions are slow when sales, stock, finance, projects and operations stay scattered across files and conversations.",
    dtscAction: "DTSC structures your priority sources, clarifies business definitions, builds dashboards and helps you read KPIs regularly.",
    deliverables: ["Executive dashboard", "KPI dictionary", "Automated report", "Workshop on reading indicators"],
    benefits: ["Reliable visibility", "Faster decisions", "Fewer debates about the numbers", "Regular follow-up of priorities"],
    examples: ["Executive dashboard", "Sales reporting", "Stock monitoring", "Power BI as a Data & BI example"],
    links: [
      { label: "Learn more about BI & KPIs", href: "/bi-kpi" },
      { label: "Understand data in Africa", href: "/data-afrique" },
    ],
  },
  {
    id: "intelligence-artificielle",
    title: "Artificial intelligence",
    eyebrow: "Save time without losing human control",
    problem: "Teams lose time on repetitive questions, document searches, summaries and qualification tasks.",
    dtscAction: "DTSC scopes realistic AI use cases: chatbot, document assistant, smart automation and predictive analysis, with human approval.",
    deliverables: ["AI assistant", "Controlled document base", "AI workflow", "Report on usage and limits"],
    benefits: ["Faster customer replies", "Higher productivity", "Documents put to better use", "Sensitive decisions approved by people"],
    examples: ["Customer chatbot", "Document assistant", "Request summaries", "Anomaly detection"],
    links: [
      { label: "Explore AI for business", href: "/ia-entreprise" },
      { label: "See AI solutions", href: "/solutions" },
    ],
  },
  {
    id: "solutions-digitales",
    title: "Digital solutions",
    eyebrow: "Bring useful processes into one place",
    problem: "Manual processes, isolated forms, unshared files and scattered tools reduce traceability and productivity.",
    dtscAction: "DTSC designs web applications, ERP, CRM, portals and internal tools only when they address a priority problem.",
    deliverables: ["Business application", "Customer portal", "Internal module", "Digital form and workflow"],
    benefits: ["One central place", "Traceability", "Less double entry", "Smoother customer experience"],
    examples: ["CRM as a digital solution", "Customer portal", "Lightweight ERP", "Approval workflow"],
    links: [
      { label: "See the solutions", href: "/solutions" },
      { label: "Scope a project", href: "/projets" },
    ],
  },
  {
    id: "audit-optimisation",
    title: "Audit & optimization",
    eyebrow: "Reduce invisible losses",
    problem: "Costs, delays, anomalies, stockouts and quality losses remain hard to correct when nobody measures them.",
    dtscAction: "DTSC analyzes flows, observes friction points, identifies causes and turns the diagnosis into a prioritized improvement plan.",
    deliverables: ["Audit report", "Process map", "Improvement plan", "Follow-up indicators"],
    benefits: ["Lower costs", "Better organization", "Clear priorities", "Faster action"],
    examples: ["Loss analysis", "Stock audit", "Sales diagnosis", "Customer journey optimization"],
    links: [
      { label: "See the industries", href: "/secteurs" },
      { label: "Request an audit", href: "/contact" },
    ],
  },
  {
    id: "formations",
    title: "Training",
    eyebrow: "Make teams self-sufficient",
    problem: "A tool creates no value if teams do not understand the data, AI, KPIs or new processes.",
    dtscAction: "DTSC runs hands-on training, workshops and adoption materials suited to technical and non-technical profiles.",
    deliverables: ["Training module", "Participant materials", "Practical exercises", "Internal certificate when planned"],
    benefits: ["Real adoption", "Self-sufficiency", "Less external dependence", "Stronger digital culture"],
    examples: ["Reading KPIs", "Data culture", "Responsible use of AI", "Adopting a dashboard"],
    links: [
      { label: "Prepare a training course", href: "/contact" },
      { label: "Read the resources", href: "/ressources" },
    ],
  },
  {
    id: "marketing-digital",
    title: "Digital marketing",
    eyebrow: "Build steady visibility",
    problem: "A company can have a good offer yet lack visibility, brand consistency, prospects or regular content.",
    dtscAction: "DTSC structures communication, campaigns, messages, visuals and acquisition journeys around your sales goals.",
    deliverables: ["Editorial calendar", "Content kit", "Digital campaign", "Visibility indicators"],
    benefits: ["More credibility", "Better-qualified prospects", "Regular communication", "A clearer brand"],
    examples: ["Social media campaign", "Message redesign", "SME customer acquisition", "Commercial branding"],
    links: [
      { label: "See the use cases", href: "/projets" },
      { label: "Contact DTSC", href: "/contact" },
    ],
  },
  {
    id: "imprimerie-numerique",
    title: "Digital printing",
    eyebrow: "Make your sales materials professional",
    problem: "Weak or inconsistent materials reduce credibility in meetings, events, training sessions and sales visits.",
    dtscAction: "DTSC designs and produces printed materials consistent with your message, offer, brand and digital campaigns.",
    deliverables: ["Flyers", "Brochures", "Business cards", "Posters and institutional materials"],
    benefits: ["A more professional image", "Credible sales materials", "Stronger field communication", "Print and digital consistency"],
    examples: ["SME sales kit", "Institutional brochure", "Training materials", "Event poster"],
    links: [
      { label: "Request a kit", href: "/contact" },
      { label: "See sample projects", href: "/projets" },
    ],
  },
];

const solutionDeepDivesEn: PublicDeepDive[] = [
  {
    id: "chatbot",
    title: "Smart chatbot",
    eyebrow: "Artificial intelligence service",
    problem: "Visitors and customers often ask the same questions, but teams do not always have time to answer quickly and clearly.",
    dtscAction: "DTSC scopes a useful chatbot for customer support, prospect qualification, FAQs, sales requests and handover to a person.",
    deliverables: ["Conversation scenarios", "Base of approved answers", "Chatbot interface", "Handover rules"],
    benefits: ["Faster answers", "Better-qualified requests", "Smoother support", "Time saved"],
    examples: ["Sales FAQ", "Prospect pre-qualification", "First-level support", "Consultation request"],
    links: [{ label: "Understand useful AI", href: "/ia-entreprise" }],
  },
  {
    id: "dashboard",
    title: "Executive dashboard",
    eyebrow: "Data & BI service",
    problem: "Management lacks a concise view to follow finance, operations, sales, projects or risks.",
    dtscAction: "DTSC turns key data into executive and operational views, with readable indicators and alert thresholds.",
    deliverables: ["Management dashboard", "Operational views", "KPI definitions", "Review routine"],
    benefits: ["Clearer management", "Quick prioritization", "Visible alerts", "Stronger accountability"],
    examples: ["General management", "Finance", "Operations", "Sales and projects"],
    links: [{ label: "See BI & KPIs", href: "/bi-kpi" }],
  },
  {
    id: "application-web",
    title: "Web application, ERP or CRM",
    eyebrow: "Digital solutions service",
    problem: "Teams work with scattered files, informal approvals and little traceability, for customers and internally.",
    dtscAction: "DTSC designs a targeted digital solution: internal management, customer portal, CRM, lightweight ERP or business workflow.",
    deliverables: ["Prototype", "User journey", "Useful modules", "Getting-started training"],
    benefits: ["Centralized information", "Traceability", "Productivity", "A more professional experience"],
    examples: ["Internal management", "Customer portal", "Sales follow-up", "Administrative workflow"],
    links: [{ label: "Scope a project", href: "/projets" }],
  },
  {
    id: "assistant-documentaire",
    title: "Document assistant",
    eyebrow: "Artificial intelligence service",
    problem: "Approved procedures, contracts, offers and documents are hard to find or use quickly.",
    dtscAction: "DTSC structures a document base and an assistant that helps search, summarize and guide without bypassing permissions.",
    deliverables: ["Document collection", "Search assistant", "Answers in context", "Confidentiality rules"],
    benefits: ["Faster search", "Fewer errors", "Shared internal knowledge", "Better answers"],
    examples: ["Procedures", "Contracts", "Sales offers", "Approved documents"],
    links: [{ label: "Explore AI for business", href: "/ia-entreprise" }],
  },
  {
    id: "workflow",
    title: "Automated workflow",
    eyebrow: "Digital solutions + Artificial intelligence",
    problem: "Reminders, approvals, reports and notifications are often manual, forgotten or too dependent on one person.",
    dtscAction: "DTSC maps the process, removes unnecessary steps and automates reminders or summaries when it brings a measurable gain.",
    deliverables: ["Workflow map", "Approval rules", "Notifications", "Follow-up report"],
    benefits: ["Fewer oversights", "Shorter lead times", "Traceability", "Clear responsibilities"],
    examples: ["Reminders", "Approval", "Reports", "Notifications"],
    links: [{ label: "See the services", href: "/services" }],
  },
  {
    id: "kit-marketing",
    title: "Digital marketing kit",
    eyebrow: "Digital marketing service",
    problem: "Communication sometimes lacks rhythm, consistency and messages clear enough to turn attention into prospects.",
    dtscAction: "DTSC prepares messages, visuals, content and campaigns aligned with your sales goals.",
    deliverables: ["Positioning", "Editorial calendar", "Visuals", "Campaign and follow-up"],
    benefits: ["Visibility", "Credibility", "Prospects", "Regular communication"],
    examples: ["SME campaign", "Social media content", "Branding", "Conversion page"],
    links: [{ label: "Contact us", href: "/contact" }],
  },
  {
    id: "supports-imprimes",
    title: "Professional printed materials",
    eyebrow: "Digital printing service",
    problem: "Field activities lose impact if brochures, cards, flyers or posters do not present the offer clearly.",
    dtscAction: "DTSC connects the sales message, design and printing to produce materials consistent with your digital presence.",
    deliverables: ["Layout", "Print-ready files", "Printed materials", "Sales variations"],
    benefits: ["A premium image", "More credible field sales", "A memorable message", "Brand consistency"],
    examples: ["Flyers", "Brochures", "Business cards", "Posters"],
    links: [{ label: "Request printed materials", href: "/contact" }],
  },
];

export type PublicLongPageKey = "services" | "solutions" | "secteurs" | "projets" | "about";

export const publicLongPagesEn: Record<PublicLongPageKey, PublicLongPage> = {
  ...publicCompanyPagesEn,
  services: {
    ...publicLongPages.services,
    eyebrow: "DTSC services",
    title: "7 digital services to improve business performance.",
    intro: "DTSC supports organizations with 7 official services: Data & BI, Artificial intelligence, Digital solutions, Audit & optimization, Training, Digital marketing and Digital printing.",
    heroLabel: "Consulting + Execution",
    // The DTSC visuals of the French page contain French text: English readers get the photos already used on the site.
    heroImage: publicLongPages.projets.heroImage,
    heroImages: publicLongPages.projets.heroImages,
    cards: withWording(serviceCards, [
      ["Data & BI", "Dashboards, KPIs, reporting and clear, data-driven management."],
      ["Artificial intelligence", "Chatbots, document assistants, predictive models and smart automation."],
      ["Digital solutions", "Web applications, ERP, CRM, customer portals and useful digital workflows."],
      ["Audit & optimization", "Analysis of costs, anomalies, losses and processes to improve."],
      ["Training", "Training on data, AI, reading KPIs and adopting digital tools."],
      ["Digital marketing", "Visibility, customer acquisition, branding and digital campaigns."],
      ["Digital printing", "Brochures, flyers, cards and professional sales materials."],
    ]),
    deepDives: serviceDeepDivesEn,
    journey: {
      heading: "How to choose the right service",
      text: "DTSC starts from the client’s problem, not from the technology. Scoping helps you choose the priority service, define a useful first deliverable and quickly check whether the action brings a gain.",
      steps: ["Needs diagnosis", "Choice of the priority service", "First deliverable", "Training or support", "Follow-up of results"],
    },
    faqs: [
      {
        question: "Which service fits your problem?",
        answer: "If the problem is about figures and indicators, start with Data & BI. If it is about repetitive tasks or documents that are hard to use, explore Artificial intelligence. If it comes from a manual process, a Digital solution or an Audit & optimization may come first.",
      },
      {
        question: "What deliverables can you receive?",
        answer: "Depending on the service, DTSC can deliver a dashboard, a prototype, an audit report, training materials, a digital campaign, an AI assistant or professional printed materials.",
      },
      {
        question: "How does DTSC measure results?",
        answer: "Every action is tied to simple indicators: time saved, data quality, fewer errors, commercial visibility, team adoption or costs avoided.",
      },
      {
        question: "How do you get started?",
        answer: "The simplest way is to describe your situation on the Contact page. DTSC then identifies the priority service and proposes a realistic first action.",
      },
    ],
    ctaLinks: [
      { label: "See the solutions", href: "/solutions" },
      { label: "Explore the industries", href: "/secteurs" },
      { label: "Request a consultation", href: "/contact" },
    ],
    sections: [
      {
        heading: "Move forward with the 7 DTSC services",
        text: "Many organizations want to progress without getting lost in offers that are hard to compare. DTSC structures its support around 7 digital services, then chooses the priority actions with you according to your goals, teams and indicators.",
        bullets: ["Initial diagnosis", "Choice of priority services", "Measurable deliverables", "Training and adoption"],
      },
      {
        heading: "Connect examples to the right services",
        text: "Dashboards, chatbots, ERP, CRM, customer portals, document assistants and digital workflows are not separate services. They are concrete examples attached to Data & BI, Artificial intelligence and Digital solutions, depending on the need.",
        bullets: ["KPI dashboards in Data & BI", "Chatbots in Artificial intelligence", "ERP, CRM and portals in Digital solutions", "Process audits in Audit & optimization"],
      },
      {
        heading: "One shared goal: measurable performance",
        text: "Each DTSC service must bring a visible gain: time saved, better follow-up, lower costs, greater visibility, tool adoption or more reliable decisions. Support stays gradual and adapted to your business reality.",
        bullets: ["Operational performance", "Lower costs", "Commercial visibility", "Team adoption"],
      },
    ],
  },
  solutions: {
    ...publicLongPages.solutions,
    eyebrow: "Solutions",
    title: "Concrete examples attached to the 7 DTSC digital services.",
    intro: "DTSC solutions illustrate the 7 digital services: they show how a chatbot, a dashboard, a portal or a document assistant can become a useful use case, without creating a parallel list of services.",
    heroLabel: "Business solutions",
    cards: withWording(solutionsCards, [
      ["Smart chatbot", "An Artificial intelligence example that qualifies needs and points people the right way."],
      ["Power BI dashboards", "A Data & BI example for tracking KPIs, reporting and decisions."],
      ["Web applications", "A Digital solutions example that structures internal operations."],
      ["Digital workflows", "An example of Digital solutions and AI that reduces double entry."],
      ["Customer portals, ERP & CRM", "Digital solutions examples that bring customer journeys together."],
      ["Document assistant", "An Artificial intelligence example for querying approved documents."],
    ]),
    deepDives: solutionDeepDivesEn,
    journey: {
      heading: "From idea to solution",
      text: "A DTSC solution is not necessarily complete software from day one. DTSC secures the journey with gradual scoping, a prototype or a first deliverable, then validation by the users.",
      steps: ["Scoping", "Prototype", "Testing", "Training", "Deployment", "Follow-up"],
    },
    faqs: [
      {
        question: "Is a solution always software?",
        answer: "No. A solution can be a dashboard, an AI assistant, a workflow, a marketing kit, a training course or printed material. Above all, it must solve a real problem.",
      },
      {
        question: "Can we start with a prototype?",
        answer: "Yes. A prototype lets you test real use, reduce risk and then decide whether a fuller deployment makes sense.",
      },
      {
        question: "How do we avoid building a useless tool?",
        answer: "DTSC starts with the problem, the users, the available data and the expected results. A tool is proposed only if it brings a measurable gain.",
      },
      {
        question: "How does each solution relate to the 7 services?",
        answer: "The chatbot and document assistant belong to AI, dashboards to Data & BI, ERP, CRM and portals to Digital solutions, and communication kits to Digital marketing or Digital printing.",
      },
    ],
    ctaLinks: [
      { label: "See the services", href: "/services" },
      { label: "See sample projects", href: "/projets" },
      { label: "Explore AI", href: "/ia-entreprise" },
      { label: "Scope a solution", href: "/contact" },
    ],
    sections: [
      {
        heading: "Artificial intelligence: chatbot and document assistant",
        text: "A chatbot or a document assistant is presented as an application of the Artificial intelligence service. It can guide visitors, qualify needs, search approved documents and prepare a logical next step, with human approval for important decisions.",
        bullets: ["Needs qualification", "Clear answers", "Handover to a person", "Controlled document search"],
      },
      {
        heading: "Data & BI and Digital solutions",
        text: "Dashboards, KPIs and reporting belong to the Data & BI service. Web applications, ERP, CRM, customer portals and internal tools belong to Digital solutions. The goal remains to centralize information, reduce wasted time and give managers a reliable view of the business.",
        bullets: ["Power BI and reporting in Data & BI", "Web applications in Digital solutions", "ERP, CRM and customer portals", "Useful digital workflows"],
      },
      {
        heading: "Audit & optimization before deployment",
        text: "Before adding more tools, DTSC can analyze processes, wasted time, anomalies and costs. This audit attaches each solution to the most relevant service and helps prioritize what has a measurable impact.",
        bullets: ["Observed processes", "Identified anomalies", "Costs to reduce", "Implementation priorities"],
      },
    ],
  },
};

export function getPublicLongPage(key: PublicLongPageKey, locale: "fr" | "en"): PublicLongPage {
  return locale === "en" ? publicLongPagesEn[key] : publicLongPages[key];
}
