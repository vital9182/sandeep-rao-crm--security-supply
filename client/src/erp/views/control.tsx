import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { BUSINESS_SCREEN_KEYS, COMPANIES, MODULES, screenKey } from "@shared/erp/modules";
import { useOrg } from "../work";
import { api, done, Row, showError } from "../lib";
import { Badge, DataTable, inputClass, Modal, Select } from "../ui";

export function Users() {
  const qc = useQueryClient();
  const { data: users = [] } = useQuery<Row[]>({ queryKey: ["users"], queryFn: () => api("GET", "/api/users") });
  const [u, setU] = useState<any>(null);
  const { data: people = [] } = useOrg();
  const save = async (body: any, message: string) => {
    try {
      await api("POST", "/api/users", body);
      await qc.invalidateQueries({ queryKey: ["users"] });
      setU(null);
      done(message);
    } catch (e) { showError(e); }
  };
  const toggle = (list: string[], items: string[], on: boolean) => (on ? Array.from(new Set([...list, ...items])) : list.filter((x) => !items.includes(x)));
  return (
    <>
      <DataTable name="Users" rows={users}
        toolbar={<Button onClick={() => setU({ active: true, access: [], companies: [...COMPANIES], password: "" })}><Plus /> New user</Button>}
        columns={[
          { label: "Name", value: (r) => r.name }, { label: "User ID", value: (r) => r.userId },
          { label: "Employee", value: (r) => { const p = people.find((x) => x.id === r.employeeId); return p ? `${p.code} · ${p.designation}` : "Not linked"; } },
          { label: "Can open", value: (r) => (r.isAdmin ? "Everything (administrator)" : `Self service + ${r.access.length} of ${BUSINESS_SCREEN_KEYS.length} screens`) },
          { label: "Companies", value: (r) => (r.isAdmin ? "All" : r.companies.join(", ")) },
          { label: "Active", value: (r) => (r.active ? "Active" : "Deactivated"), render: (r) => (
            <span className="flex items-center gap-2">
              <Switch aria-label={`${r.name} active`} checked={r.active} onCheckedChange={(active) => save({ ...r, active }, active ? "Activated" : "Deactivated")} />
              <Badge text={r.active ? "Active" : "Deactivated"} tone={r.active ? "green" : "red"} />
            </span>) },
        ]}
        actions={(r) => <Button size="sm" variant="outline" onClick={() => setU({ ...r, password: "" })}><Pencil /> Access</Button>} />
      {u && (
        <Modal wide title={u.id ? `Access for ${u.name}` : "New user"} onClose={() => setU(null)}>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-medium">Name<input className={inputClass} value={u.name ?? ""} onChange={(e) => setU({ ...u, name: e.target.value })} /></label>
            <label className="text-sm font-medium">User ID<input className={inputClass} autoComplete="off" value={u.userId ?? ""} onChange={(e) => setU({ ...u, userId: e.target.value })} /></label>
            <label className="text-sm font-medium">{u.id ? "New password (optional)" : "Password"}<input className={inputClass} type="password" autoComplete="new-password" value={u.password} onChange={(e) => setU({ ...u, password: e.target.value })} /></label>
          </div>
          <label className="text-sm font-medium">Employee this login belongs to (decides their team, approvals and self service)
            <Select label="Employee" value={u.employeeId ?? ""} onChange={(v) => setU({ ...u, employeeId: v })} placeholder="Not linked" options={people.map((p) => ({ value: p.id, label: `${p.name} - ${p.designation} (${p.code})` }))} />
          </label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!u.isAdmin} onChange={(e) => setU({ ...u, isAdmin: e.target.checked })} /> Administrator (everything)</label>
          {!u.isAdmin && <>
            <div>
              <div className="mb-1 text-sm font-semibold">Companies</div>
              <div className="flex flex-wrap gap-4">
                {COMPANIES.map((c) => <label key={c} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={u.companies.includes(c)} onChange={(e) => setU({ ...u, companies: toggle(u.companies, [c], e.target.checked) })} /> {c}</label>)}
              </div>
            </div>
            <div>
              <div className="mb-1 text-sm font-semibold">Modules and menus</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {MODULES.filter((m) => !m.self).map((m) => {
                  const keys = m.screens.map((s) => screenKey(m, s));
                  return (
                    <div key={m.key} className="rounded-lg border p-2">
                      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={keys.every((k) => u.access.includes(k))} onChange={(e) => setU({ ...u, access: toggle(u.access, keys, e.target.checked) })} /> {m.label}</label>
                      <div className="mt-1 space-y-0.5 pl-6">
                        {m.screens.map((s) => <label key={s.key} className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={u.access.includes(screenKey(m, s))} onChange={(e) => setU({ ...u, access: toggle(u.access, [screenKey(m, s)], e.target.checked) })} /> {s.label}</label>)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>}
          <div className="flex justify-end"><Button onClick={() => save(u, "User saved")}>Save user</Button></div>
        </Modal>
      )}
    </>
  );
}
