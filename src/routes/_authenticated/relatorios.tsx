import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BarChart, Bar, CartesianGrid, Cell, LineChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownToLine, ArrowLeft, ArrowRight, RefreshCw, Lightbulb, PackageSearch, Clock3 } from "lucide-react";
import { toast } from "sonner";
import { Shell, Stat, headMeta } from "@/components/app/Shell";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { reportsQueryOptions } from "@/lib/reports.data";
import { AGE_BANDS, PERIODS, ageBand, ageDays, buildReport, confirmedSoc, normalizeReportFilters, receivedDate, reportSheets } from "@/lib/reports";
import { CARRIERS, CATEGORIES, exportXlsx, fmtDate } from "@/lib/returns";
import { ReceivingReport } from "@/components/app/ReceivingReport";

type Search = { period?: string; carrier?: string; category?: string; age?: string; q?: string; scope?: string; page?: number };
export const Route = createFileRoute("/_authenticated/relatorios")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    period: typeof s["period"] === "string" ? s["period"] : "30",
    carrier: typeof s["carrier"] === "string" ? s["carrier"] : "all",
    category: typeof s["category"] === "string" ? s["category"] : "all",
    age: typeof s["age"] === "string" ? s["age"] : "all",
    q: typeof s["q"] === "string" ? s["q"] : "",
    scope: typeof s["scope"] === "string" ? s["scope"] : "base",
    page: typeof s["page"] === "number" && Number.isFinite(s["page"]) ? s["page"] : 1,
  }),
  loader: async ({ context }) => { await context.queryClient.ensureQueryData(reportsQueryOptions()); },
  head: () => headMeta("Relatórios — Blink Retornos", "Desempenho da base: recebimentos, envios SOC comprovados, estoque, permanência e qualidade do cadastro."),
  component: ReportsPage,
  pendingComponent: () => <div className="p-8 text-muted-foreground" role="status">Carregando relatórios…</div>,
  errorComponent: ReportsError,
  notFoundComponent: () => <div className="p-8">Relatório não encontrado.</div>,
});

const CATEGORY_COLORS: Record<string, string> = { devolucao: "var(--cat-devolucao)", pudo: "var(--cat-pudo)", duplicado: "var(--cat-duplicado)", avaria: "var(--cat-avaria)" };
const num = (n: number) => n.toLocaleString("pt-BR");
const days = (n: number | null) => n === null ? "Sem dados suficientes" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias`;
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const SCOPES = [{ id: "base", name: "Na base agora" }, { id: "received", name: "Recebidos no período" }, { id: "sent", name: "SOC confirmado no período" }, { id: "legacy", name: "Legado" }, { id: "all", name: "Todos os ativos" }];

function ReportsPage() {
  const { user } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/relatorios" });
  const { data, dataUpdatedAt, isFetching, refetch } = useSuspenseQuery(reportsQueryOptions());
  const [now, setNow] = useState(() => new Date());
  const [exporting, setExporting] = useState(false);
  const details = useRef<HTMLElement>(null);
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(timer); }, []);
  const filters = normalizeReportFilters(search);
  const report = useMemo(() => buildReport(data, filters, now), [data, filters.period, filters.carrier, filters.category, now]);
  const update = (patch: Search) => { void navigate({ search: (prev) => ({ ...prev, ...patch, page: patch.page ?? 1 }), replace: true, resetScroll: false }); };
  const scope = SCOPES.some((s) => s.id === search.scope) ? search.scope ?? "base" : "base";
  const age = AGE_BANDS.some((b) => b.id === search.age) ? search.age ?? "all" : "all";
  const source = scope === "sent" ? report.sent : scope === "received" ? report.received : scope === "legacy" ? report.legacy : scope === "all" ? report.active : report.base;
  const matches = source.filter((p) => (scope !== "base" || age === "all" || ageBand(ageDays(p, now)) === age) && p.code.toLowerCase().includes((search.q ?? "").toLowerCase().trim()));
  const pageCount = Math.max(1, Math.ceil(matches.length / 25));
  const page = Math.max(1, Math.min(pageCount, Math.floor(search.page ?? 1)));
  const rows = matches.slice((page - 1) * 25, page * 25);
  const showBand = (id: string) => { update({ age: id, scope: "base", q: "" }); details.current?.scrollIntoView({ block: "start", behavior: "instant" }); };
  async function download() {
    setExporting(true);
    try { exportXlsx(`blink-relatorios-${now.toISOString().slice(0, 10)}.xlsx`, reportSheets(report)); }
    catch { toast.error("Não foi possível exportar o relatório. Tente novamente."); }
    finally { setExporting(false); }
  }

  return <Shell email={user.email ?? ""} title="Relatórios" subtitle="Desempenho da base · recebimentos, envios comprovados e fila atual">
    <div className="flex flex-col gap-4 border-y py-4 xl:flex-row xl:items-end">
      <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
        <Filter label="Período do fluxo" value={filters.period} options={PERIODS} onChange={(period) => update({ period })} />
        <Filter label="Transportadora" value={filters.carrier} options={[{ id: "all", name: "Todas" }, ...CARRIERS]} onChange={(carrier) => update({ carrier })} />
        <Filter label="Categoria" value={filters.category} options={[{ id: "all", name: "Todas" }, ...CATEGORIES]} onChange={(category) => update({ category })} />
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="icon" aria-label="Atualizar relatórios" title="Atualizar relatórios" disabled={isFetching} onClick={() => { setNow(new Date()); void refetch(); }}><RefreshCw aria-hidden="true" className={isFetching ? "animate-spin motion-reduce:animate-none" : ""} /></Button>
        <Button className="flex-1 xl:flex-none" onClick={download} disabled={exporting || !report.active.length}><ArrowDownToLine aria-hidden="true" />{exporting ? "Exportando…" : "Exportar XLSX"}</Button>
      </div>
    </div>
    <p className="text-xs text-muted-foreground">Fluxo: {filters.period === "all" ? "todo período" : `${report.start.toLocaleDateString("pt-BR")} a ${now.toLocaleDateString("pt-BR")}`} · Estoque, legado e distribuições: situação atual, sem corte de período. Arquivados ficam fora. Atualizado em {fmtDate(new Date(dataUpdatedAt).toISOString())}.</p>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Indicadores operacionais">
      <Stat label="Recebidos no período" value={num(report.received.length)} />
      <Stat label="SOC confirmado no período" value={num(report.sent.length)} tone="dark" />
      <Stat label="Devolvidos à Total Express/iMile no período" value={num(report.returnedPeriod.length)} />
      <Stat label="Na base agora" value={num(report.base.length)} />
      <Stat label="Na base há mais de 3 dias" value={num(report.old3.length)} tone={report.old3.length ? "accent" : undefined} />
      <Stat label="Legado aguardando conferência" value={num(report.legacy.length)} />
    </div>
    {(report.fallback.length > 0 || report.undatedSoc > 0 || report.unproven > 0) && <div role="note" className="space-y-1 border-l-2 border-accent pl-3 text-xs text-muted-foreground">
      {report.fallback.length > 0 && <p>{num(report.fallback.length)} pacotes na base sem data de recebimento: entrada e idade usam a data de cadastro (created_at) como fallback; {num(report.received.filter((p) => !p.received_at).length)} dessas entradas estão no período.</p>}
      {report.unproven > 0 && <p>{num(report.unproven)} envios sem comprovante de importação ficam fora de todos os totais SOC.</p>}
      {report.undatedSoc > 0 && <p>{num(report.undatedSoc)} envios com comprovante, mas sem data válida de envio, ficam fora do fluxo do período.</p>}
    </div>}
    {!report.active.length ? <Empty text="Nenhum pacote ativo para esta transportadora e categoria." /> : <>
      <section aria-labelledby="flow-title" className="border-b pb-6">
        <SectionTitle id="flow-title" title="Entradas e envios por dia" subtitle="Entrada pela data de recebimento; SOC pela data de envio e comprovante de importação." />
        <div className="mt-3 flex flex-wrap gap-5 text-xs"><Legend label="Entradas na base" dot="bg-chart-3" /><Legend label="SOC confirmado" dot="bg-chart-2" /></div>
        {report.received.length + report.sent.length === 0 ? <Empty text="Sem recebimentos ou envios confirmados neste período. A fila atual continua nos indicadores." /> : <ChartFrame>
          <ResponsiveContainer width="100%" height="100%"><LineChart data={report.timeline} margin={{ top: 16, right: 12, left: -20, bottom: 8 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey="day" tickFormatter={dayLabel} minTickGap={35} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} />
            <Tooltip content={<ReportTooltip />} labelFormatter={(label) => new Date(`${label}T12:00:00`).toLocaleDateString("pt-BR")} />
            <Line dataKey="received" name="Entradas na base" stroke="var(--chart-3)" strokeWidth={2} dot={report.timeline.length < 10} isAnimationActive={false} />
            <Line dataKey="sent" name="SOC confirmado" stroke="var(--chart-2)" strokeWidth={2} dot={report.timeline.length < 10} isAnimationActive={false} />
          </LineChart></ResponsiveContainer>
        </ChartFrame>}
      </section>
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <section className="min-w-0 border-b pb-6">
          <SectionTitle title="Situação por transportadora" subtitle="Estado atual dos ativos · SOC somente com comprovante" />
          <div className="mt-3 flex flex-wrap gap-4 text-xs"><Legend label="Na base" dot="bg-chart-3" /><Legend label="SOC com comprovante" dot="bg-chart-2" /><Legend label="Legado" dot="bg-chart-4" /></div>
          <ChartFrame><ResponsiveContainer width="100%" height="100%"><BarChart data={report.carriers} margin={{ top: 16, left: -20, right: 8 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey="name" tickLine={false} axisLine={false} /><YAxis allowDecimals={false} axisLine={false} tickLine={false} /><Tooltip content={<ReportTooltip />} cursor={{ fill: "var(--muted)" }} />
            <Bar dataKey="base" name="Na base" stackId="status" fill="var(--chart-3)" maxBarSize={60} isAnimationActive={false} /><Bar dataKey="soc" name="SOC com comprovante" stackId="status" fill="var(--chart-2)" isAnimationActive={false} /><Bar dataKey="legacy" name="Legado" stackId="status" fill="var(--chart-4)" isAnimationActive={false} />
          </BarChart></ResponsiveContainer></ChartFrame>
        </section>
        <section className="min-w-0 border-b pb-6">
          <SectionTitle title="Distribuição por categoria" subtitle="Todos os ativos atuais · PUDO é coleta, não Devolução" />
          <ChartFrame><ResponsiveContainer width="100%" height="100%"><BarChart data={report.categories} layout="vertical" margin={{ top: 16, left: 0, right: 24 }} accessibilityLayer>
            <CartesianGrid horizontal={false} stroke="var(--border)" /><XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} /><YAxis type="category" dataKey="name" width={85} axisLine={false} tickLine={false} /><Tooltip content={<ReportTooltip />} cursor={{ fill: "var(--muted)" }} />
            <Bar dataKey="value" name="Pacotes ativos" maxBarSize={35} isAnimationActive={false}>{report.categories.map((c) => <Cell key={c.id} fill={CATEGORY_COLORS[c.id]} />)}</Bar>
          </BarChart></ResponsiveContainer></ChartFrame>
        </section>
      </div>
      <section className="border-b pb-6">
        <SectionTitle title="Tempo de permanência até o SOC" subtitle="Somente envios confirmados no período com recebimento e envio reais. Fallback não entra na amostra." />
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div><p className="text-xs text-muted-foreground">Média</p><p className="mt-1 text-lg font-semibold">{days(report.mean)}</p></div>
          <div><p className="text-xs text-muted-foreground">Mediana</p><p className="mt-1 text-lg font-semibold">{days(report.median)}</p></div>
          <div><p className="text-xs text-muted-foreground">Amostras válidas</p><p className="mt-1 font-mono text-lg font-semibold">{num(report.samples.length)}</p></div>
        </div>
      </section>
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <section className="min-w-0 border-b pb-6">
          <SectionTitle title="Idade da fila atual" subtitle="Tempo decorrido desde o recebimento (ou cadastro, quando indicado)" />
          <ChartFrame><ResponsiveContainer width="100%" height="100%"><BarChart data={report.bands} margin={{ top: 12, left: -20, right: 8 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey="name" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} axisLine={false} tickLine={false} /><Tooltip content={<ReportTooltip />} cursor={{ fill: "var(--muted)" }} /><Bar dataKey="value" name="Na base" fill="var(--chart-1)" maxBarSize={45} isAnimationActive={false} />
          </BarChart></ResponsiveContainer></ChartFrame>
          <div className="grid grid-cols-2 gap-2">{report.bands.map((b) => <Button variant="outline" key={b.id} onClick={() => showBand(b.id)} className="h-auto min-h-10 justify-between gap-2 whitespace-normal text-xs" aria-label={`Ver pacotes: ${b.name}`}><span>{b.name}</span><span className="font-mono font-semibold">{num(b.value)}</span></Button>)}</div>
        </section>
        <section className="min-w-0 border-b pb-6">
          <SectionTitle title="Cidades com maior fila" subtitle="Pacotes na base agora · até 10 cidades com mais pendências" />
          <Table><TableHeader><TableRow><TableHead>Cidade</TableHead><TableHead className="text-right">Pacotes</TableHead></TableRow></TableHeader><TableBody>
            {report.cities.filter((c) => c.name !== "Cidade não informada").slice(0, 10).map((c) => <TableRow key={c.name}><TableCell className="break-words">{c.name}</TableCell><TableCell className="text-right font-mono">{num(c.value)}</TableCell></TableRow>)}
            <TableRow><TableCell>Cidade não informada</TableCell><TableCell className="text-right font-mono">{num(report.cities.find((c) => c.name === "Cidade não informada")?.value ?? 0)}</TableCell></TableRow>
          </TableBody></Table>
          <p className="mt-3 text-xs text-muted-foreground">Cidade é opcional. Completar o cadastro ajuda a identificar concentrações por localidade.</p>
        </section>
      </div>
      <section className="border-b pb-6">
        <SectionTitle title="Completude do cadastro" subtitle={`Cidade e peso são campos opcionais · ${num(report.active.length)} registros ativos atuais`} />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Completeness label="Cidade" filled={report.cityFilled} total={report.active.length} />
          <Completeness label="Peso (kg)" filled={report.weightFilled} total={report.active.length} />
        </div>
      </section>
      {report.insights.length > 0 && <section className="border-b pb-6"><h2 className="flex items-center gap-2 text-base font-semibold"><Lightbulb aria-hidden="true" className="size-4 text-accent" />Observações operacionais</h2><ul className="mt-3 grid gap-3 text-sm lg:grid-cols-2">{report.insights.map((insight) => <li className="border-l-2 border-sidebar-primary pl-3" key={insight}>{insight}</li>)}</ul></section>}
    </>}
    <section ref={details} className="min-w-0 scroll-mt-4" aria-labelledby="detail-title">
      <SectionTitle id="detail-title" title="Pacotes em detalhe" subtitle="Lista de apoio à análise · somente registros ativos" />
      <div className="my-4 grid gap-3 sm:grid-cols-3">
        <Filter label="Lista" value={scope} options={SCOPES} onChange={(scope) => update({ scope, age: "all" })} />
        <Filter label="Faixa de idade" value={scope === "base" ? age : "all"} options={[{ id: "all", name: "Todas as idades" }, ...AGE_BANDS]} onChange={(age) => update({ age, scope: "base" })} />
        <label className="space-y-1.5 text-xs font-medium">Código de rastreio<Input aria-label="Buscar código de rastreio" value={search.q ?? ""} placeholder="Buscar BR / AWB / código" onChange={(e) => update({ q: e.target.value })} /></label>
      </div>
      <p className="mb-2 text-xs text-muted-foreground">{num(matches.length)} pacotes nesta lista · {scope === "received" || scope === "sent" ? "fluxo do período selecionado" : "situação atual, sem corte de período"}</p>
      {!rows.length ? <Empty text="Nenhum pacote corresponde aos filtros desta lista." /> : <Table><TableHeader><TableRow><TableHead>Código de rastreio</TableHead><TableHead>Transportadora / categoria</TableHead><TableHead>Situação</TableHead><TableHead>Recebimento</TableHead><TableHead>Idade na base</TableHead><TableHead>Envio SOC comprovado</TableHead><TableHead>Cidade / peso (kg)</TableHead></TableRow></TableHeader><TableBody>
        {rows.map((p) => <TableRow key={p.id}>
          <TableCell className="whitespace-nowrap font-mono">{p.code}</TableCell>
          <TableCell><span className="whitespace-nowrap">{CARRIERS.find((c) => c.id === p.carrier)?.name}</span><span className="block text-xs text-muted-foreground">{CATEGORIES.find((c) => c.id === p.category)?.name}</span></TableCell>
          <TableCell>{p.stage === "na_base" ? "Na base" : p.stage === "conferencia_legado" ? "Legado" : confirmedSoc(p) ? "SOC com comprovante" : "Envio sem comprovante"}</TableCell>
          <TableCell className="whitespace-nowrap">{receivedDate(p) ? fmtDate(receivedDate(p) ?? "") : "Não informado"}{!p.received_at && p.stage === "na_base" && <span className="block text-xs text-muted-foreground">Cadastro · fallback</span>}</TableCell>
          <TableCell className="whitespace-nowrap">{p.stage === "na_base" ? days(ageDays(p, now)) : "—"}</TableCell>
          <TableCell className="whitespace-nowrap">{confirmedSoc(p) && p.sent_at ? fmtDate(p.sent_at) : "—"}</TableCell>
          <TableCell><span>{p.district?.trim() || "Cidade não informada"}</span><span className="block text-xs text-muted-foreground">{p.weight_kg == null ? "Peso não informado" : `${p.weight_kg.toLocaleString("pt-BR")} kg`}</span></TableCell>
        </TableRow>)}
      </TableBody></Table>}
      <div className="mt-4 flex items-center justify-between gap-3"><span className="text-xs text-muted-foreground">Página {page} de {pageCount}</span><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Página anterior" disabled={page <= 1} onClick={() => update({ page: page - 1 })}><ArrowLeft /></Button><Button variant="outline" size="icon" aria-label="Próxima página" disabled={page >= pageCount} onClick={() => update({ page: page + 1 })}><ArrowRight /></Button></div></div>
    </section>
    <ReceivingReport />
  </Shell>;
}

function Filter({ label, value, options, onChange }: { label: string; value: string; options: readonly { id: string; name: string }[]; onChange: (value: string) => void }) {
  return <div className="space-y-1.5"><p className="text-xs font-medium">{label}</p><Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label}><SelectValue /></SelectTrigger><SelectContent>{options.map((o) => <SelectItem value={o.id} key={o.id}>{o.name}</SelectItem>)}</SelectContent></Select></div>;
}
function SectionTitle({ title, subtitle, id }: { title: string; subtitle: string; id?: string }) { return <div><h2 id={id} className="text-base font-semibold">{title}</h2><p className="mt-1 text-xs text-muted-foreground">{subtitle}</p></div>; }
function Legend({ label, dot }: { label: string; dot: string }) { return <span className="flex items-center gap-2"><span className={`size-2.5 shrink-0 rounded-sm ${dot}`} />{label}</span>; }
function ChartFrame({ children }: { children: ReactNode }) { return <div className="mt-4 h-64 min-w-0 text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground">{children}</div>; }
function ReportTooltip({ active, payload, label }: { active?: boolean; payload?: readonly { name?: unknown; value?: unknown }[]; label?: unknown }) {
  if (!active || !payload?.length) return null;
  return <div className="max-w-64 space-y-1 rounded-md border bg-popover p-3 text-xs text-popover-foreground shadow-sm"><p className="font-semibold">{String(label ?? "")}</p>{payload.map((p, i) => <p key={i} className="flex justify-between gap-4"><span>{String(p.name ?? "Pacotes")}</span><span className="font-mono font-semibold">{num(Number(p.value ?? 0))}</span></p>)}</div>;
}
function Completeness({ label, filled, total }: { label: string; filled: number; total: number }) { return <div><h3 className="text-sm font-medium">{label}</h3><p className="mt-1 text-sm"><span className="font-mono font-semibold">{num(filled)}</span> preenchidos · <span className="font-mono font-semibold">{num(total - filled)}</span> não informados</p><progress aria-label={`${label}: preenchimento`} value={filled} max={Math.max(1, total)} className="mt-2 h-2 w-full overflow-hidden rounded-sm [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-sidebar-primary [&::-moz-progress-bar]:bg-sidebar-primary" /></div>; }
function Empty({ text }: { text: string }) { return <div className="flex min-h-40 flex-col items-center justify-center gap-3 py-6 text-center text-sm text-muted-foreground" role="status"><PackageSearch aria-hidden="true" className="size-7" /><p>{text}</p></div>; }
function ReportsError() { const router = useRouter(); return <div className="space-y-4 p-8" role="alert"><h1 className="text-xl font-semibold">Não foi possível carregar os relatórios</h1><p className="text-sm text-muted-foreground">Verifique sua conexão e tente novamente.</p><Button onClick={() => void router.invalidate()}><Clock3 />Tentar novamente</Button></div>; }