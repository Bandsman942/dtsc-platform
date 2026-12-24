import type { LegalDocument } from "@/lib/legal/types";

export const privacyEn: LegalDocument = {
  title: "Privacy policy",
  intro: "Which data DTSC processes, why, with whom, for how long, and how to exercise your rights.",
  essentials: [
    { title: "No sale, no targeted advertising", text: "Your data is used to provide, secure and improve the service." },
    { title: "Each company is isolated", text: "One organization cannot see another’s data. DTSC does not open a client’s private modules without authorization." },
    { title: "Hosted outside the DRC", text: "Technical providers host the data abroad. We say which ones and why." },
    { title: "An answer within 30 days", text: "You can view, correct, retrieve or erase your data, free of charge." },
  ],
  sections: [
    {
      id: "responsable",
      title: "Who is responsible for your data",
      summary: "DTSC for your account. The company that recorded you for its own files.",
      blocks: [
        { type: "table", caption: "Who is responsible in each case", head: ["Situation", "Controller", "DTSC’s role"], rows: [
          ["Public website, account, subscription, support, newsletter", "DTSC", "Decides on the uses described here"],
          ["Customers, employees, patients, students or suppliers entered by a client company", "The client company", "Processor: handles this data on its instructions"],
          ["Group shared by several companies", "Each participant for what they share", "Hosts the discussions"],
        ] },
        { type: "text", text: "If a company recorded you, send it your request first. DTSC helps it answer." },
      ],
      references: [{ law: "digitalCode", articles: "2, 184, 224, 229" }],
    },
    {
      id: "donnees",
      title: "The data we process",
      summary: "What you give us, what your use produces and what your company enters.",
      blocks: [
        { type: "table", caption: "Categories of data", head: ["Category", "Examples"], rows: [
          ["Account", "Name, email, phone, company, photo, language, time zone, preferences"],
          ["Security", "Hashed password, two-factor authentication, connected devices, recognized browsers"],
          ["Exchanges", "Messages, voice messages, photos, files, comments, tickets, conversations with assistants"],
          ["Calls and meetings", "Participants, time, duration and call events. DTSC Platform does not record the sound or picture of calls"],
          ["Subscription", "Plan, invoices, payments, payment references. DTSC does not keep your payment codes"],
          ["Business data", "Customers, sales, stock, contracts, attendance, payroll, accounting, entered by your company"],
          ["Industry data", "Patients, prescriptions, students, guardians, beneficiaries, entered by the facility"],
          ["Contact", "Contact details and request sent through the form, the newsletter or the website assistant"],
          ["Technical", "IP address, browser, page or route called, date, status, duration, log of sensitive actions"],
        ] },
        { type: "text", text: "For visits to the public website, DTSC records the page, the page you came from and the type of browser, without a tracking cookie." },
      ],
      references: [{ law: "digitalCode", articles: "183, 194, 220" }],
    },
    {
      id: "finalites",
      title: "Why we use it",
      summary: "Each use has a precise reason, and we do not reuse your data for anything else.",
      blocks: [
        { type: "table", caption: "Uses and legal grounds", head: ["Use", "Ground"], rows: [
          ["Create your account and provide the service you asked for", "Your agreement at sign-up and the performance of the service"],
          ["Invoice, keep accounts, answer an authority", "Legal obligation"],
          ["Protect accounts, detect abuse, keep a record of sensitive actions", "Security obligation"],
          ["Answer a request or a ticket", "Your request"],
          ["Answer with an assistant", "Your request, within your access rights"],
          ["Send the newsletter", "Your consent, which you can withdraw"],
          ["Measure visits and improve the service", "Statistics without advertising or commercial profiling"],
        ] },
      ],
      references: [{ law: "digitalCode", articles: "192, 193, 196" }, { law: "constitution", articles: "31" }],
    },
    {
      id: "sensibles",
      title: "Health and other sensitive data",
      summary: "Access to this data is restricted, and the facility remains responsible for it.",
      blocks: [
        { type: "text", text: "The Healthcare and Pharmacy modules contain patient records, test results, prescriptions and insurance cover. They are for authorized facilities and professionals." },
        { type: "list", items: [
          "Clinical details are hidden from people who have no right to see them, including the company’s administrators.",
          "Every time a medical document is opened, it is logged.",
          "The facility completes the formalities and obtains the authorizations required for medical data, biometric data and national identification numbers.",
          "The medical record is covered by professional secrecy.",
        ] },
        { type: "text", text: "Do not write medical, political, religious or judicial information in a ticket, a comment or a general conversation." },
      ],
      references: [{ law: "digitalCode", articles: "187, 195, 203, 206" }, { law: "health", articles: "32 to 36" }],
    },
    {
      id: "mineurs",
      title: "Children and students",
      summary: "A minor’s data is processed with the agreement of a parent or guardian.",
      blocks: [
        { type: "text", text: "DTSC Platform is not intended for children. The Education module lets a school manage its students and their guardians: the school collects the necessary agreement, informs families and limits access to its staff." },
        { type: "text", text: "If a child has created an account without agreement, write to us to have it deleted." },
      ],
      references: [{ law: "digitalCode", articles: "237, 247" }],
    },
    {
      id: "ia",
      title: "Artificial intelligence",
      summary: "Your question and the useful extracts are sent to a model provider, which produces the answer.",
      blocks: [
        { type: "list", items: [
          "The assistant receives your message, part of the conversation and the extracts of documents or data that you have the right to view.",
          "The models come from OpenAI or from other providers connected through OpenRouter. DTSC turns off the storage of answers at OpenAI and asks OpenRouter for providers that neither keep nor collect the content.",
          "The public website assistant sees no account and no company data.",
          "No decision about you is made by AI alone.",
          "You can delete a conversation.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "209, 224, 235" }],
    },
    {
      id: "acces",
      title: "Who sees your data",
      summary: "Only the people who need it, according to their role.",
      blocks: [
        { type: "list", items: [
          "In a company: active members, according to their position and rights. The administrator manages these rights.",
          "At DTSC: the people in charge of accounts, subscriptions, support and security. A ticket shows only what you put in it.",
          "In a group: the members who accepted the invitation.",
          "An authority: only if the law requires it, after the request has been checked.",
        ] },
        { type: "text", text: "DTSC does not sell or rent out your data." },
      ],
      references: [{ law: "digitalCode", articles: "37, 197 to 200, 219" }],
    },
    {
      id: "prestataires",
      title: "Our technical providers",
      summary: "They act for DTSC, each for a precise task.",
      blocks: [
        { type: "table", caption: "Providers", head: ["Provider", "Task", "Data concerned"], rows: [
          ["Vercel", "Application hosting", "Requests and technical logs"],
          ["Neon", "Database", "Account and business data"],
          ["Supabase", "File storage", "Documents, photos, voice messages"],
          ["Upstash", "Abuse limits and online presence", "Short-lived technical identifiers"],
          ["LiveKit", "Audio and video calls", "Call stream, not recorded by DTSC"],
          ["OpenAI, OpenRouter", "Assistant answers", "Messages and useful extracts"],
          ["Zoho Mail", "Service and contact emails", "Address and content of the message"],
          ["MaishaPay", "Online payment, when it is open", "Reference, amount and status"],
        ] },
        { type: "text", text: "A provider is involved only if the matching feature is turned on. Notifications also go through your browser’s own service." },
      ],
      references: [{ law: "digitalCode", articles: "224, 229 to 231" }],
    },
    {
      id: "transferts",
      title: "Hosting and transfers outside the DRC",
      summary: "Your data leaves the DRC, because our providers host it abroad.",
      blocks: [
        { type: "text", text: "The Digital Code sets the principle that personal data is hosted in the DRC and regulates transfers to another country. Today, the application, the database and the files are hosted outside the DRC, notably in the United States and the European Union." },
        { type: "list", items: [
          "The transfer is necessary to perform the service you ask for. It carries a risk: protection and remedies may differ from those of the DRC.",
          "Each provider receives only what its task requires.",
          "Formalities with the authority are the responsibility of DTSC for its own processing and of the client company for its own. DTSC gives it the information it needs.",
          "DTSC is studying a second infrastructure and will update this page before any change of country.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "186 to 191, 201, 202" }, { law: "malabo" }],
    },
    {
      id: "conservation",
      title: "How long we keep it",
      summary: "As long as the use or the law requires, and no longer.",
      blocks: [
        { type: "table", caption: "Retention periods", head: ["Data", "Period"], rows: [
          ["Account and preferences", "As long as the account exists, then erased on request"],
          ["Sign-in session", "30 days at most"],
          ["Recognized browser", "180 days"],
          ["Invoices and accounting documents", "10 years"],
          ["Medical record", "At least 10 years, under the facility’s responsibility"],
          ["A company’s business data", "Length of the contract, then returned or erased according to its instructions and obligations"],
          ["Messages, documents and conversations", "Until you or the company delete them"],
          ["Contact requests and newsletter", "The time needed to handle the request, or until you withdraw"],
          ["Security logs", "The time needed for security and evidence"],
          ["Proof of your agreement", "As long as the account exists and the agreement can be disputed"],
        ] },
        { type: "text", text: "Erased data may remain in a backup for a short time before it is replaced." },
      ],
      references: [{ law: "digitalCode", articles: "193, 215, 220" }, { law: "accounting" }, { law: "health", articles: "35" }],
    },
    {
      id: "securite",
      title: "How we protect it",
      summary: "Limited access, encrypted connections and a record of sensitive actions.",
      blocks: [
        { type: "list", items: [
          "Encrypted connections between your device and the platform.",
          "Hashed passwords: DTSC cannot read them.",
          "Two-factor authentication, backup codes, new sign-in alert and remote sign-out.",
          "A new identity check before a sensitive operation.",
          "Rights checked on the server and data separated by company.",
          "Limited attempts and a log of important actions.",
        ] },
        { type: "text", text: "No system is infallible. In the event of a data breach, DTSC informs the authority and the people concerned without delay. Report a vulnerability to the contact address." },
      ],
      references: [{ law: "digitalCode", articles: "219, 221, 223, 243, 244" }],
    },
    {
      id: "droits",
      title: "Your rights",
      summary: "An email is enough, and it is free.",
      blocks: [
        { type: "table", caption: "Rights and time limits", head: ["Right", "What you can ask for", "Time limit", "Article of the Code"], rows: [
          ["Access", "Know which data we hold, and why", "30 days", "209, 239"],
          ["Copy", "Receive a copy of this information", "60 days", "210"],
          ["Rectification", "Correct wrong or incomplete data", "30 days", "214"],
          ["Erasure", "Delete data that is no longer needed", "30 days", "215"],
          ["Objection", "Refuse a use on legitimate grounds, or any marketing", "30 days", "70, 213"],
          ["Portability", "Retrieve your data in a reusable format", "30 days", "211, 239"],
          ["Withdrawal of consent", "Take back your agreement as easily as you gave it", "At any time", "196"],
          ["After death", "Leave instructions about your data", "At any time", "208"],
        ] },
        { type: "text", text: "A complex request may take 60 more days: you are told within the first 30 days. A refusal is always explained, for example when the law requires an invoice to be kept." },
      ],
      references: [{ law: "digitalCode", articles: "208 to 216, 238 to 241" }, { law: "gdpr", articles: "12 to 22" }],
    },
    {
      id: "reclamation",
      title: "Write to DTSC or to the authority",
      summary: "An email with the subject “Personal data” reaches the right person.",
      blocks: [
        { type: "list", items: [
          "Write to DTSC from your account address. We may check your identity before answering.",
          "You can also turn to the authority. The Code provides for a Data Protection Authority. Until it is created, a ministerial order of 17 August 2024 has given its tasks to the posts and telecommunications regulator (ARPTIC, formerly ARPTC).",
          "You can claim compensation in court if processing has caused you damage.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "249 to 252, 262, 263" }],
    },
    {
      id: "prospection",
      title: "Newsletter and messages",
      summary: "No advertising without your agreement, and you can stop at any time for free.",
      blocks: [
        { type: "list", items: [
          "The newsletter is sent only if you asked for it.",
          "To stop receiving it, write to DTSC: the request is confirmed and your choice is kept.",
          "Security, billing and support messages are necessary for the service. Other notifications are managed in Settings.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "68 to 72" }],
    },
    {
      id: "evolutions",
      title: "Changes to this policy",
      summary: "A new use of your data is announced before it starts.",
      blocks: [
        { type: "text", text: "DTSC is preparing connectors, an API for partners, automatic renewal and automations. Before each one opens, this page will say which data it uses, and your agreement will be requested where the law requires it." },
        { type: "text", text: "The version and the date appear at the top of the page. An important change is announced in the application or by email." },
      ],
      references: [{ law: "digitalCode", articles: "34, 193, 196" }],
    },
  ],
};
