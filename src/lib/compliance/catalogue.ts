/**
 * The fixed fact catalogue (v1).
 *
 * Order matters: the verdict engine picks the *first* entry whose keyword
 * appears in the requirement quote, so more specific types sit above the
 * broader ones they would otherwise be swallowed by.
 */

import type { FactGroup, FactType } from "./types";

export interface FactDefinition {
  type: FactType;
  label: string;
  group: FactGroup;
  /** Phrases that claim a requirement for this fact. Lowercase, word-boundary matched. */
  keywords: string[];
}

export const FACT_CATALOGUE: readonly FactDefinition[] = [
  {
    type: "insurance.professional_indemnity",
    label: "Professional indemnity insurance",
    group: "Insurance",
    keywords: ["professional indemnity", "professional liability", "pi cover"],
  },
  {
    type: "insurance.public_liability",
    label: "Public liability insurance",
    group: "Insurance",
    keywords: ["public liability"],
  },
  {
    type: "insurance.employers_liability",
    label: "Employers' liability insurance",
    group: "Insurance",
    keywords: ["employers liability", "employer's liability"],
  },
  {
    type: "insurance.cyber",
    label: "Cyber liability insurance",
    group: "Insurance",
    keywords: ["cyber liability", "cyber insurance"],
  },
  {
    type: "cert.iso_27001",
    label: "ISO 27001",
    group: "Certifications",
    keywords: ["iso 27001", "iso/iec 27001"],
  },
  {
    type: "cert.iso_9001",
    label: "ISO 9001",
    group: "Certifications",
    keywords: ["iso 9001"],
  },
  {
    type: "cert.iso_14001",
    label: "ISO 14001",
    group: "Certifications",
    keywords: ["iso 14001"],
  },
  {
    type: "cert.cyber_essentials",
    label: "Cyber Essentials",
    group: "Certifications",
    keywords: ["cyber essentials"],
  },
  {
    type: "cert.soc2",
    label: "SOC 2",
    group: "Certifications",
    keywords: ["soc 2", "soc2"],
  },
  {
    type: "policy.gdpr",
    label: "Data protection / GDPR policy",
    group: "Policies",
    keywords: ["gdpr", "data protection"],
  },
  {
    type: "policy.information_security",
    label: "Information security policy",
    group: "Policies",
    keywords: ["information security policy"],
  },
  {
    type: "policy.health_safety",
    label: "Health and safety policy",
    group: "Policies",
    keywords: ["health and safety", "h&s policy"],
  },
  {
    type: "policy.environmental",
    label: "Environmental policy",
    group: "Policies",
    keywords: ["environmental policy", "environmental management"],
  },
  {
    type: "policy.anti_bribery",
    label: "Anti-bribery policy",
    group: "Policies",
    keywords: ["anti-bribery", "bribery act"],
  },
  {
    type: "policy.equality",
    label: "Equality and diversity policy",
    group: "Policies",
    keywords: ["equality", "diversity", "equal opportunities"],
  },
  {
    type: "policy.modern_slavery",
    label: "Modern slavery statement",
    group: "Policies",
    keywords: ["modern slavery"],
  },
  {
    type: "policy.business_continuity",
    label: "Business continuity plan",
    group: "Policies",
    keywords: ["business continuity", "disaster recovery"],
  },
  {
    type: "policy.safeguarding",
    label: "Safeguarding policy",
    group: "Policies",
    keywords: ["safeguarding"],
  },
  {
    type: "reg.companies_house",
    label: "Company registration",
    group: "Registrations",
    keywords: ["companies house", "company registration number"],
  },
  {
    type: "reg.vat",
    label: "VAT registration",
    group: "Registrations",
    keywords: ["vat registration", "vat number"],
  },
  {
    type: "reg.duns",
    label: "DUNS number",
    group: "Registrations",
    keywords: ["duns"],
  },
  {
    type: "reg.ico",
    label: "ICO registration",
    group: "Registrations",
    keywords: ["ico registration", "information commissioner"],
  },
  {
    type: "fin.turnover",
    label: "Annual turnover",
    group: "Financial",
    keywords: ["turnover", "annual revenue"],
  },
  {
    type: "fin.years_trading",
    label: "Years trading",
    group: "Financial",
    keywords: ["years trading", "trading history", "incorporated since"],
  },
  {
    type: "fin.audited_accounts",
    label: "Audited accounts",
    group: "Financial",
    keywords: ["audited accounts", "statutory accounts"],
  },
  {
    type: "refs.references",
    label: "Client references",
    group: "References",
    keywords: ["references", "referees"],
  },
  {
    type: "refs.case_studies",
    label: "Case studies",
    group: "References",
    keywords: ["case study", "case studies"],
  },
  {
    type: "refs.public_sector",
    label: "Public sector experience",
    group: "References",
    keywords: ["public sector experience", "public sector contracts"],
  },
];

const BY_TYPE = new Map<FactType, FactDefinition>(
  FACT_CATALOGUE.map((entry) => [entry.type, entry]),
);

export function factDefinition(type: FactType): FactDefinition {
  const found = BY_TYPE.get(type);
  if (!found) throw new Error(`Unknown fact type: ${type}`);
  return found;
}

/** The label shown beside a verdict. */
export function factLabel(type: FactType): string {
  return factDefinition(type).label;
}

/** True when the string is one of the catalogue's types. */
export function isFactType(value: string): value is FactType {
  return BY_TYPE.has(value as FactType);
}
