import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CARRIERS, type Carrier } from "@/lib/returns";
import { citiesFor, RECEIVING_PERIODS, type ReceivingFilters as Filters } from "@/lib/receiving";

export function ReceivingSelect({ label, value, options, onChange }: { label: string; value: string; options: readonly { id: string; name: string }[]; onChange: (value: string) => void }) {
  return <div className="min-w-0 space-y-1.5"><p className="text-xs font-medium">{label}</p><Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label} className="w-full"><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent>{options.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent></Select></div>;
}
export function ReceivingFilters({ value, onChange }: { value: Filters; onChange: (filters: Filters) => void }) {
  return <div className="grid min-w-0 gap-3 sm:grid-cols-3">
    <ReceivingSelect label="Período dos recebimentos" value={value.period} options={RECEIVING_PERIODS} onChange={(period) => onChange({ ...value, period })} />
    <ReceivingSelect label="Visualizar transportadora" value={value.carrier} options={[{ id: "all", name: "Todas" }, ...CARRIERS]} onChange={(id) => { const carrier = CARRIERS.find((c) => c.id === id)?.id ?? "all"; onChange({ ...value, carrier, city: citiesFor(carrier).includes(value.city) ? value.city : "all" }); }} />
    <ReceivingSelect label="Visualizar bipagens" value={value.city} options={[{ id: "all", name: "Todas as cidades" }, ...citiesFor(value.carrier).map((name) => ({ id: name, name }))]} onChange={(city) => onChange({ ...value, city })} />
  </div>;
}