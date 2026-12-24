/** Demo tender used to prefill the landing-page textarea. */
export const SAMPLE_TENDER = `Invitation to Tender — Digital Case Management Platform

1. Scope of Requirements
1.1 The Supplier shall provide a cloud-hosted case management system supporting at least 500 concurrent users.
1.2 The solution must integrate with the Authority's existing Active Directory for single sign-on.
1.3 Suppliers should describe their approach to accessibility and WCAG 2.2 AA compliance in no more than 500 words.
1.4 The Supplier will ensure all data is encrypted at rest and in transit.
1.5 The system must provide an audit trail of every record change for a minimum of seven years.

2. Commercial Requirements
2.1 The total price must be submitted using the pricing schedule and shall be fixed for the first 24 months.
2.2 Payment will be made within 30 days of a valid invoice.
2.3 Bidders should offer a day rate for additional development work.
2.4 Suppliers must provide evidence of professional indemnity insurance of at least £5m.

3. Legal Requirements
3.1 The Supplier must comply with all applicable data protection legislation, including GDPR.
3.2 The Supplier shall indemnify the Authority against any breach of confidentiality.
3.3 The contract will be governed by the law of England and Wales.
3.4 Bidders should confirm whether they will subcontract any part of the service.

4. Experience
4.1 Bidders must provide two references from similar projects delivered in the last three years.
4.2 Suppliers should demonstrate a track record of delivering comparable public sector contracts.
4.3 The Supplier must hold ISO 27001 certification and provide evidence of accreditation.
4.4 Experience of migrating legacy case data from on-premise systems is desirable.

5. Submission
5.1 Responses must be submitted by 12 March 2025.
5.2 Bidders should provide a written case study, maximum 750 words, no later than 31/03/2025.
5.3 All clarification questions must be raised before 28 February 2025.
`;

/**
 * The sample tender after Addendum No. 1: a consolidated revised document for
 * the diff checker's "Load sample" button. It removes one requirement, changes
 * four (verbatim text, word limit, mandatory status, deadline) and adds one, so
 * every column of the Changes Detected view has something to show.
 */
export const SAMPLE_AMENDMENT = `Invitation to Tender — Digital Case Management Platform (consolidated after Addendum No. 1)

1. Scope of Requirements
1.1 The Supplier shall provide a cloud-hosted case management system supporting at least 500 concurrent users.
1.3 Suppliers should describe their approach to accessibility and WCAG 2.2 AA compliance in no more than 750 words.
1.4 The Supplier will ensure all data is encrypted at rest and in transit.
1.5 The system must provide an audit trail of every record change for a minimum of seven years.

2. Commercial Requirements
2.1 The total price must be submitted using the pricing schedule and shall be fixed for the first 24 months.
2.2 Payment will be made within 30 days of a valid invoice.
2.3 Bidders should offer a day rate for additional development work.
2.4 Suppliers must provide evidence of professional indemnity insurance of at least £10m.

3. Legal Requirements
3.1 The Supplier must comply with all applicable data protection legislation, including GDPR.
3.2 The Supplier shall indemnify the Authority against any breach of confidentiality.
3.3 The contract will be governed by the law of England and Wales.
3.4 Bidders must confirm whether they will subcontract any part of the service.

4. Experience
4.1 Bidders must provide two references from similar projects delivered in the last three years.
4.2 Suppliers should demonstrate a track record of delivering comparable public sector contracts.
4.3 The Supplier must hold ISO 27001 certification and provide evidence of accreditation.
4.4 Experience of migrating legacy case data from on-premise systems is desirable.

5. Submission
5.1 Responses must be submitted by 26 March 2025.
5.2 Bidders should provide a written case study, maximum 750 words, no later than 31/03/2025.
5.3 All clarification questions must be raised before 28 February 2025.

6. Service Continuity
6.1 The Supplier must provide a service continuity plan covering all critical systems and shall review it annually.
`;
