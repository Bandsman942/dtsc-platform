import type { LegalDocument } from "@/lib/legal/types";

export const termsEn: LegalDocument = {
  title: "Terms of use",
  intro: "The rules that apply when you use the public website, an account, the application, support or a DTSC Platform subscription.",
  essentials: [
    { title: "Your data stays yours", text: "You only allow us to host and display it so that the service works." },
    { title: "No automatic charge", text: "A subscription is renewed only when you ask for it." },
    { title: "AI suggests, you decide", text: "Check an answer before you use it. A sensitive action waits for your confirmation." },
    { title: "Changes are announced", text: "A current contract does not change without 30 working days’ notice." },
  ],
  sections: [
    {
      id: "editeur",
      title: "Who provides the service",
      summary: "DTSC, a digital consulting firm based in Kinshasa, publishes DTSC Platform.",
      blocks: [
        { type: "text", text: "DTSC (Data and Tech Solutions Consulting) helps organizations improve their performance with 7 digital services: Data and BI, artificial intelligence, digital solutions, audit and optimization, training, digital marketing and digital printing. DTSC Platform is its online software." },
        { type: "text", text: "DTSC’s identification details appear at the bottom of this page." },
      ],
      references: [{ law: "digitalCode", articles: "3, 52" }],
    },
    {
      id: "acceptation",
      title: "What you accept",
      summary: "Creating an account means agreeing to these terms and to the privacy policy.",
      blocks: [
        { type: "text", text: "When you sign up, you tick a box. DTSC records the version you accepted, the date and the language." },
        { type: "list", items: [
          "A contract, quote or purchase order signed with DTSC takes precedence over these terms for what it covers.",
          "Consulting, training or development work is always covered by a separate written agreement.",
          "These pages exist in French and in English. If the two versions differ, the French version applies.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "53 to 56, 196" }],
    },
    {
      id: "compte",
      title: "Your account",
      summary: "One account per person, accurate information and a password kept secret.",
      blocks: [
        { type: "list", items: [
          "Give accurate information and keep it up to date.",
          "Do not share your account. Choose a password of at least 12 characters and turn on two-factor authentication.",
          "Tell DTSC as soon as you suspect unauthorized access.",
          "A company’s workspace opens only to its active members. A role at DTSC does not give access to a client’s private data.",
          "DTSC Platform is for professionals. A minor may not open an account without the agreement of a parent or guardian.",
        ] },
        { type: "text", text: "DTSC may limit or suspend an account in the event of fraud, intrusion, non-payment or breach of these rules. Except in a security emergency, you are told first and can respond." },
      ],
      references: [{ law: "digitalCode", articles: "30, 247" }],
    },
    {
      id: "services",
      title: "The services",
      summary: "What you can use depends on your plan, your role and your industry.",
      blocks: [
        { type: "table", caption: "DTSC Platform services", head: ["Service", "What it lets you do", "Access"], rows: [
          ["Public website and documentation", "Discover DTSC, read resources and guides, write to the team", "Open"],
          ["Personal account", "Profile, security, chatbot, knowledge documents, notifications", "Sign-up"],
          ["Collaboration", "Messages, groups, announcements, calendar, meetings, audio and video calls", "By plan and invitation"],
          ["Business management", "Customers, sales, purchasing, stock, HR and payroll, projects, treasury, accounting, documents and approvals", "Organization subscription"],
          ["Industry modules", "Healthcare, pharmacy, retail, gaming, production and tailoring, education, non-profits", "Matching industry and plan"],
          ["Support", "Tickets and request follow-up", "Account"],
        ] },
        { type: "text", text: "A module shown in a presentation is not necessarily included in your plan. The Pricing page and your Subscription area show what is really open." },
      ],
      references: [{ law: "digitalCode", articles: "29, 31" }],
    },
    {
      id: "paiement",
      title: "Plans, prices and payment",
      summary: "Prices are monthly, shown in US dollars, and paid before activation.",
      blocks: [
        { type: "list", items: [
          "The prices and limits shown in Pricing are the ones applied to your account.",
          "Before paying, check the plan, the period and the amount. You can correct or abandon the order.",
          "Payment is made online when this option is open, through the provider MaishaPay, or by a payment that the DTSC team checks.",
          "The subscription is active once payment is confirmed. Your invoices stay in your workspace.",
          "No renewal is charged automatically. At the end of the period, you ask for renewal or the subscription stops.",
        ] },
        { type: "text", text: "Without a valid subscription, access may be reduced to viewing and support until the situation is resolved." },
      ],
      references: [{ law: "digitalCode", articles: "31, 52 to 57" }],
    },
    {
      id: "retractation",
      title: "Withdrawal, ending and refunds",
      summary: "A non-professional customer can withdraw, and anyone can end their subscription.",
      blocks: [
        { type: "list", items: [
          "If you are not acting in a professional capacity, you can withdraw within 48 hours of ordering a service, without giving a reason. Write to DTSC by email.",
          "The refund is made within 72 hours. If the service has started, the part already provided remains payable.",
          "To end a subscription, do not renew it or write to support.",
          "Before the end, export your data from the modules. For the rest, ask support for a copy.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "61 to 65, 211" }],
    },
    {
      id: "usage",
      title: "Rules of use",
      summary: "Use the service lawfully, without harming others or the platform.",
      blocks: [
        { type: "text", text: "You must not:" },
        { type: "list", items: [
          "access the data of another person or company without authorization;",
          "bypass security, test for vulnerabilities without written agreement or overload the service;",
          "publish content that is unlawful, misleading, hateful or infringes the rights of others;",
          "send advertising messages to people who have not agreed to receive them;",
          "resell access or copy the software without agreement.",
        ] },
        { type: "text", text: "The client company is responsible for the data it enters about its customers, patients, students or employees. It must have the right to process it and must inform these people." },
      ],
      references: [{ law: "digitalCode", articles: "36, 68 to 72, 192, 193, 220" }],
    },
    {
      id: "contenus",
      title: "Content and ownership",
      summary: "Your content is yours. The software and the brand are DTSC’s.",
      blocks: [
        { type: "list", items: [
          "You keep all rights to your data, documents and messages. You allow DTSC to host, back up and display them to provide the service, and nothing more.",
          "The software, templates, texts, visuals and the DTSC brand remain the property of DTSC or their authors.",
          "Announcements, comments and groups are professional spaces. DTSC may remove unlawful content and tells you why.",
          "To report content, use the Report option or write to support.",
        ] },
      ],
      references: [{ law: "copyright" }, { law: "digitalCode", articles: "36" }],
    },
    {
      id: "ia",
      title: "Assistants and artificial intelligence",
      summary: "An AI answer can be wrong: it helps, it does not replace a professional.",
      blocks: [
        { type: "list", items: [
          "Assistants explain, summarize, search and prepare drafts or actions.",
          "A sensitive action, such as sending a request or changing business data, waits for your confirmation and respects your access rights.",
          "An answer is not a medical diagnosis, legal or financial advice, or a commitment by DTSC.",
          "Each plan sets a volume of messages and documents.",
          "Do not give an assistant a password, a code or information you have no right to share.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "209, 235" }],
    },
    {
      id: "secteurs",
      title: "Healthcare, pharmacy, education and finance",
      summary: "The tool supports a regulated profession. The professional keeps their obligations.",
      blocks: [
        { type: "list", items: [
          "Healthcare and pharmacy: care and dispensing decisions belong to authorized professionals. The facility guarantees professional secrecy and keeps the medical record.",
          "Education: the school obtains the agreement of parents or guardians where the law requires it.",
          "Accounting, payroll and tax: calculations rely on your settings. Have them approved by your accountant before filing.",
          "Insurance: a submission to an insurer or an external system binds the facility that approves it.",
        ] },
      ],
      references: [{ law: "health", articles: "32 to 36" }, { law: "digitalCode", articles: "187, 195, 247" }, { law: "accounting" }],
    },
    {
      id: "disponibilite",
      title: "Availability and liability",
      summary: "DTSC runs the service with care and answers for its own failures.",
      blocks: [
        { type: "list", items: [
          "A planned maintenance interruption is announced. An urgent security operation may take place without notice.",
          "DTSC relies on its providers’ backups. Keep your own copy of important documents too.",
          "DTSC answers for the performance of its service, including when it uses a provider.",
          "DTSC does not answer for damage caused by the user’s fault, by a third party unrelated to the service or by force majeure.",
        ] },
        { type: "text", text: "Nothing in these terms takes away the rights that the law guarantees to consumers." },
      ],
      references: [{ law: "digitalCode", articles: "29, 51, 59" }],
    },
    {
      id: "evolutions",
      title: "What DTSC is preparing",
      summary: "These developments are planned, but they are neither available nor promised.",
      blocks: [
        { type: "list", items: [
          "automatic renewal, only with your express agreement and a simple way to stop it;",
          "an API for partners, with a contract, dedicated credentials and limited rights;",
          "connectors to other services, turned on and authorized by you;",
          "scheduled automations, limited by the rights of their author;",
          "new retail trades, such as supermarkets, fashion or electronics;",
          "a stronger infrastructure to keep the service running after a failure.",
        ] },
        { type: "text", text: "Buy a plan for what it contains today. If a development changes how your data is used, the privacy policy is updated before it goes live." },
      ],
      references: [{ law: "digitalCode", articles: "193, 196" }],
    },
    {
      id: "modification",
      title: "Changes to these terms",
      summary: "You are told in advance and can leave at no cost.",
      blocks: [
        { type: "list", items: [
          "A change that affects a current contract is announced in writing at least 30 working days before it takes effect.",
          "You can terminate without penalty until 60 working days after that date, unless you have accepted the change.",
          "A change required by law applies on the date the law sets.",
          "The version and the date appear at the top of this page. This version applies to accounts created from that date, and to current contracts after the notice period.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "34" }],
    },
    {
      id: "reclamation",
      title: "Complaints and applicable law",
      summary: "Write to us first: you get an answer within 72 hours.",
      blocks: [
        { type: "list", items: [
          "Send your complaint by email or through a support ticket, with the date and the facts.",
          "If no agreement is found, you can turn to the competent regulator or to the courts.",
          "The law of the Democratic Republic of the Congo applies. The competent courts are those of Kinshasa, unless the law gives you access to another court.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "65, 80, 82" }],
    },
  ],
};
