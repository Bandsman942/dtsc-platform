// PharmacySale is validated by the pharmacist with VALIDATED, not the ERP approval enum.
export function hasRequiredPharmacistValidation(validationRequired: boolean, pharmacistValidationStatus: string) {
  return !validationRequired || pharmacistValidationStatus === "VALIDATED";
}
