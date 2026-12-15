import { useMemo } from "react";
import { useClients, useLeads } from "@/lib/queries";
import { leadLabel, partyId, type PartyRef } from "@shared/party";

/** Whoever a story is for: a client, or a lead (work before the sale). */
export type Party = {
  id: string;
  kind: "client" | "lead";
  name: string; // the company name
  label: string; // as shown on boards and lists ("Lead: name" for leads)
  stage: string;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
};

export function useParties() {
  const { data: clients } = useClients();
  const { data: leads } = useLeads();
  return useMemo(() => {
    const list: Party[] = [
      ...((clients ?? []) as any[]).map((c) => ({ ...c, kind: "client" as const, label: c.name })),
      ...((leads ?? []) as any[]).map((l) => ({ ...l, kind: "lead" as const, label: leadLabel(l.name) })),
    ];
    const byId = new Map(list.map((p) => [p.id, p]));
    const of = (x: PartyRef | null | undefined) => (x ? byId.get(partyId(x)) ?? null : null);
    return {
      parties: list,
      of,
      labelOf: (x: PartyRef) => of(x)?.label ?? (x.leadId ? "Lead" : "Unknown Client"),
      pathOf: (x: PartyRef) => (x.leadId ? `/leads/${x.leadId}` : `/clients/${x.clientId}`),
    };
  }, [clients, leads]);
}
