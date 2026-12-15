// A story or repeating task belongs to exactly one "party": a client, or a lead (work before the sale).
export type PartyRef = { clientId?: string | null; leadId?: string | null };

/** The id of the client or lead the work belongs to. */
export const partyId = (x: PartyRef): string => x.clientId || x.leadId || "";

/** How a lead is shown wherever client names appear. */
export const leadLabel = (name: string) => `Lead: ${name}`;
