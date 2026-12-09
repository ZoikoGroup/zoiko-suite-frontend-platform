// Vocabularies the obligation forms offer. The command contract itself is in
// ./console-state.ts.

/**
 * Submission channels the console offers.
 *
 * Free-form in the service — it stores whatever string arrives and never reads it
 * back for a decision. This list constrains our own form only, and is not a
 * backend guarantee.
 */
export const SUBMISSION_CHANNELS = ["API", "PORTAL", "SFTP", "EMAIL", "POST"] as const;

/** Filing types the console offers. Also data-only in the service. */
export const FILING_TYPES = [
  "VAT_RETURN",
  "CORPORATE_TAX_RETURN",
  "WITHHOLDING_TAX_RETURN",
  "ANNUAL_ACCOUNTS",
  "CONFIRMATION_STATEMENT",
  "PAYROLL_SUBMISSION",
  "REGULATORY_DISCLOSURE",
] as const;
