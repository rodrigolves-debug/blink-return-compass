import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReceivingFilters, ReceivingSelect } from "./ReceivingFilters";
import { bahiaDay, carrierName, receivingSheets, receivingSummary, type Grouping, type ReceivingFilters as Filters } from "@/lib/receiving";
import { fetchReceiving, receivingQuery } from "@/lib/receiving.data";
import { exportXlsx } from "@/lib/returns";
import { fetchReceivingCafColumns } from "@/lib/caf.data";
import { useReceivingLive } from "@/hooks/use-receiving-live";

export function ReceivingReport() {
  const [filters, setFilters] = useState<Filters>(() => ({ carrier: "all", city: "all", period: "month", day: bahiaDay(new Date()) }));
  const [grouping, setGrouping] = useState<Grouping>("day");
  const [exporting, setExporting] = useState(false);
  const query = useQuery(receivingQuery(filters, true));
  const { live } = useReceivingLive();
  const report = useMemo(() => receivingSummary(query.data?.rows ?? [], grouping), [query.data, grouping]);
  useEffect(() => { const t = setInterval(() => setFilters((f) => ({ ...f, day: bahiaDay(new Date()) })), 60_000); return () => clearInterval(t); }, []);
  async function download() {
    setExporting(true);
    try { const { rows } = await fetchReceiving(filters, true); exportXlsx(`blink-relatorio-recebimento-${filters.day}.xlsx`, receivingSheets(rows, grouping, await fetchReceivingCafColumns(rows))); }
    catch { toast.error("Não foi possível exportar os recebimentos. Tente novamente."); }
    finally { setExporting(false); }
  }
  return <section aria-labelledby="receiving-report-title" className="min-w-0 space-y-4 border-t-2 border-primary pt-8">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="receiving-report-title" className="text-xl font-bold">Recebimento de pacotes</h2><p className="mt-1 text-sm text-muted-foreground">Dados deste módulo; não somados a Devoluções, PUDO ou SOC.</p></div><Button variant="outline" disabled={exporting || !query.data} onClick={download}><Download />{exporting ? "Exportando…" : "Exportar relatório de recebimento"}</Button></div>
    <ReceivingFilters value={filters} onChange={setFilters} />
    <div className="flex flex-wrap items-end justify-between gap-4"><div className="w-48"><ReceivingSelect label="Agrupamento" value={grouping} options={[{ id: "day", name: "Dia" }, { id: "month", name: "Mês" }, { id: "year", name: "Ano" }]} onChange={(v) => setGrouping(v === "month" ? "month" : v === "year" ? "year" : "day")} /></div><p className="text-xs text-muted-foreground">America/Bahia · {live ? "Ao vivo" : "Reconectando…"}</p></div>
    {query.isPending ? <p role="status">Carregando recebimentos…</p> : query.isError ? <div role="alert" className="space-y-2"><p>Não foi possível carregar os recebimentos.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw />Tentar novamente</Button></div> : <>
      <div className="border-l-4 border-primary pl-4"><p className="text-sm text-muted-foreground">Total recebido no período</p><p className="font-mono text-3xl font-semibold">{report.total.toLocaleString("pt-BR")}</p></div>
      {!report.total ? <p className="py-10 text-center text-sm text-muted-foreground" role="status">Nenhum recebimento neste período e filtros.</p> : <>
        <div aria-label="Volume de recebimentos por período" className="h-64 min-w-0 text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground"><ResponsiveContainer width="100%" height="100%"><BarChart data={report.timeline} margin={{ left: -20, right: 8 }} accessibilityLayer><CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey="period" minTickGap={35} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} /><Tooltip content={({ active, payload, label }) => active && payload?.length ? <div className="rounded-md border bg-popover p-3 text-popover-foreground shadow-sm">{String(label)} · {String(payload[0]?.value ?? 0)} pacotes</div> : null} cursor={{ fill: "var(--muted)" }} /><Bar dataKey="count" name="Pacotes recebidos" fill="var(--chart-1)" maxBarSize={48} isAnimationActive={false} /></BarChart></ResponsiveContainer></div>
        <Table><TableHeader><TableRow><TableHead>Transportadora</TableHead><TableHead>Cidade</TableHead><TableHead className="text-right">Pacotes recebidos</TableHead></TableRow></TableHeader><TableBody>{report.cities.map((r) => <TableRow key={`${r.carrier}:${r.city}`}><TableCell>{carrierName(r.carrier)}</TableCell><TableCell>{r.city}</TableCell><TableCell className="text-right font-mono">{r.count}</TableCell></TableRow>)}</TableBody></Table>
      </>}
    </>}
  </section>;
}