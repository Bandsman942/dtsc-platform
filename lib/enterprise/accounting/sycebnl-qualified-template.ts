export const SYCEBNL_QUALIFIED_TEMPLATE = "OHADA_SYCEBNL@1.0.0";

export function isSycebnlRdcOrganization(organization: { sectorCode: string | null; country: string | null } | null) {
  if (organization?.sectorCode !== "NGO_ASBL" || !organization.country) return false;
  const country = organization.country.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase().trim();
  return ["CD", "COD", "RDC", "DRC", "CONGO-KINSHASA", "REPUBLIQUE DEMOCRATIQUE DU CONGO", "DEMOCRATIC REPUBLIC OF THE CONGO"].includes(country);
}
