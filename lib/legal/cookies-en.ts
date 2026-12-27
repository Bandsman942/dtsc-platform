import type { LegalDocument } from "@/lib/legal/types";

export const cookiesEn: LegalDocument = {
  title: "Cookie policy",
  intro: "The cookies and information that the DTSC Platform website and application keep on your device, with their purpose and duration.",
  essentials: [
    { title: "No advertising cookie", text: "No social media pixel and no measurement tool from another company." },
    { title: "Seven cookies", text: "They sign you in, protect your account or remember a choice." },
    { title: "No banner to click", text: "Nothing optional is stored. If that changes, your agreement will be requested first." },
  ],
  sections: [
    {
      id: "liste",
      title: "The cookies we use",
      summary: "Each cookie has a task and a duration.",
      blocks: [
        { type: "table", caption: "DTSC Platform cookies", head: ["Name", "What it is for", "Duration"], rows: [
          ["dtsc_session", "Keep you signed in and check your rights", "Idle time chosen in Settings, 30 minutes by default, 30 days at most"],
          ["dtsc_mfa_challenge", "Complete a sign-in with two-factor authentication", "5 minutes"],
          ["dtsc_stepup", "Confirm your identity before a sensitive operation", "5 minutes"],
          ["dtsc_known_browser", "Recognize this browser and alert you to a new sign-in", "180 days"],
          ["dtsc_locale", "Remember your language", "1 year"],
          ["dtsc_companies_…", "Remember your favorite companies", "1 year"],
          ["dtsc-retail-customer", "Keep the customer chosen at the point of sale", "8 hours"],
        ] },
        { type: "text", text: "Sign-in and security cookies cannot be read by the page’s code. They are shared between DTSC Platform’s official addresses, so that you do not have to sign in to each one." },
        { type: "text", text: "If traffic looks suspicious, the host may check your browser and set a short-lived technical cookie so that it does not repeat the check on every page." },
      ],
      references: [{ law: "digitalCode", articles: "193, 220, 221" }],
    },
    {
      id: "stockage",
      title: "Information kept in the browser",
      summary: "Display settings stay on your device.",
      blocks: [
        { type: "table", caption: "Local storage", head: ["Information", "Why", "Duration"], rows: [
          ["Light or dark theme", "Keep the look you chose", "Until you clear it"],
          ["Dismissed installation prompt", "Avoid showing it too often", "Until you clear it"],
          ["Notifications already shown", "Avoid duplicates between tabs", "Until you clear it"],
          ["Shortcuts and filters", "Find your modules and lists again", "Until you clear it"],
          ["Last activity", "Sign out all tabs at the same time", "Until you clear it"],
          ["Position in a page and current call", "Return to the right place, change page during a call", "Until the tab is closed"],
          ["Notice about new legal texts already seen", "Not show it again while you work", "Until the tab is closed"],
          ["Cash desk or bank import in progress", "Avoid losing an entry in progress", "Until the tab is closed"],
          ["Offline cash desk, if your company turns it on", "Continue without a connection, with encrypted drafts", "Until the drafts are sent or cleared"],
        ] },
      ],
      references: [{ law: "digitalCode", articles: "193, 220" }],
    },
    {
      id: "application",
      title: "Installed application and notifications",
      summary: "The application keeps display files, never your private pages.",
      blocks: [
        { type: "list", items: [
          "The cache contains images, icons, code and an offline page without personal data.",
          "Private pages and responses that contain your data are not cached by the application.",
          "A notification is sent only if you allow it in your browser. The subscription is removed from the device when you sign out.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "196, 243" }],
    },
    {
      id: "audience",
      title: "Measuring visits",
      summary: "We count visits without a cookie and without following a person.",
      blocks: [
        { type: "text", text: "For each visit to a public page, the server records the page, the page you came from and the type of browser. No visitor identifier is created, and these figures are not shared with any advertising network." },
        { type: "text", text: "Technical logs, which contain the IP address, are used for security and troubleshooting. The privacy policy describes them." },
      ],
      references: [{ law: "digitalCode", articles: "193, 219" }],
    },
    {
      id: "gerer",
      title: "Manage or clear",
      summary: "Everything can be cleared from your browser settings.",
      blocks: [
        { type: "list", items: [
          "Open your browser’s privacy settings, then clear the data of the site dtsc-platform.com.",
          "You will be signed out. Language, theme and shortcuts will return to their initial setting.",
          "Blocking sign-in cookies prevents your workspace from opening. The public website remains readable.",
          "To close your other sessions, use Settings, then Security.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "196, 215" }],
    },
    {
      id: "avenir",
      title: "If an optional cookie is added one day",
      summary: "It will wait for your agreement, and refusing will be as easy as accepting.",
      blocks: [
        { type: "text", text: "Measurement by another company, embedded video or advertising: before anything is stored, DTSC would explain the purpose, the duration and the recipient. You could change your mind at any time. This page would be updated first." },
      ],
      references: [{ law: "digitalCode", articles: "196, 202" }, { law: "gdpr", articles: "7" }],
    },
  ],
};
