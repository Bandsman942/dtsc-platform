/** Company presentation. `name` to `whatsapp` are only defaults: read the current values with `getDtscIdentity()`. */
export const dtsc = {
  name: "DTSC",
  fullName: "Data and Tech Solutions Consulting",
  slogan: "Le numérique au service de votre performance",
  sloganEn: "Digital services that drive your performance",
  website: "dtsc-platform.com",
  email: process.env.DTSC_CONTACT_EMAIL || "contact@dtsc-platform.com",
  whatsapp: "+243971935917",
  summary:
    "DTSC est un cabinet basé à Kinshasa. Il aide les organisations à mieux compter, mieux s’organiser et mieux se faire connaître : données et tableaux de bord, intelligence artificielle, applications sur mesure, audit, formations, marketing digital et imprimerie numérique.",
  summaryEn:
    "DTSC is a firm based in Kinshasa. It helps organizations count better, organize better and become better known: data and dashboards, artificial intelligence, custom applications, audits, training, digital marketing and digital printing.",
  vision: "Que chaque entreprise africaine sache, chaque soir, où elle en est.",
  mission: "Aider les entreprises à mieux compter, mieux s’organiser et mieux se faire connaître.",
  targets: ["Assurances", "Cliniques", "Pharmacies", "PME"],
  organizationRoles: [
    { title: "Chief Executive Officer — CEO", mission: "Définit la vision stratégique, représente DTSC et supervise les objectifs globaux.", missionEn: "Defines the strategic vision, represents DTSC and oversees its overall objectives." },
    { title: "Chief Operations Officer — COO", mission: "Transforme la stratégie en actions concrètes et coordonne l'exécution.", missionEn: "Turns strategy into concrete action and coordinates execution." },
    { title: "Chief Technical Officer — CTO", mission: "Pilote la stratégie technologique, la sécurité et l'évolutivité des solutions.", missionEn: "Leads the technology strategy, security and scalability of our solutions." },
    { title: "Human Resources and Chief Financial Officer — HR & CFO", mission: "Assure la gestion administrative, financière et humaine.", missionEn: "Handles administrative, financial and human resources management." },
    { title: "Legal Advisor — LA", mission: "Sécurise les contrats, la conformité et les engagements de DTSC.", missionEn: "Secures DTSC’s contracts, compliance and commitments." },
    { title: "Management & Projects Officer — MPO", mission: "Cadre, suit et coordonne les projets numériques.", missionEn: "Scopes, follows and coordinates digital projects." },
    { title: "Supply Chain Officer — SCO", mission: "Gère les achats, fournisseurs, stocks, actifs et besoins logistiques.", missionEn: "Manages purchasing, suppliers, stock, assets and logistics needs." },
  ],
};

export const defaultAdmin = {
  email: process.env.DEFAULT_ADMIN_EMAIL || process.env.ADMIN_EMAIL,
  password: process.env.DEFAULT_ADMIN_PASSWORD,
};
