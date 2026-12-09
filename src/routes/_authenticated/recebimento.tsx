import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Download, ScanLine, Volume2, VolumeX, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { Shell, headMeta } from "@/components/app/Shell";
import { ReceivingSelect } from "@/components/app/ReceivingFilters";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CARRIERS, exportXlsx, normalizeCode, type Carrier } from "@/lib/returns";
import { bahiaDay, bahiaTime, carrierName, citiesFor, RECEIVING_PERIODS, receivingSheets, validateReceiving, type ReceivingFilters as Filters, type ReceivingScan } from "@/lib/receiving";
import { fetchReceiving, receivingQuery, submitReceiving } from "@/lib/receiving.data";
import { useReceivingLive } from "@/hooks/use-receiving-live";
import { useReceivingSound } from "@/hooks/use-receiving-sound";
import { CafAwbCard, CafReceiving } from "@/components/app/CafReceiving";
import { CodeLabels } from "@/components/app/CodeLabels";
import { cafDetailQuery, fetchCafLinks, fetchReceivingCafColumns, submitCaf } from "@/lib/caf.data";
import { NO_CAF, cafFeedback, isCafAwb } from "@/lib/caf";

export const Route = createFileRoute("/_authenticated/recebimento")({
  head: () => headMeta("Recebimento — Blink Retornos", "Bipagem por cidade, monitoramento ao vivo e exportação de recebimentos independentes dos fluxos de devolução e SOC."),
  component: ReceivingPage,
});

function ReceivingPage() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const scanner = useRef("");
  const sound = useReceivingSound();
  const { live, recent } = useReceivingLive();
  const [carrier, setCarrier] = useState<Carrier>("shopee");
  const [tripId, setTripId] = useState("");
  const caf = useQuery(cafDetailQuery(tripId));
  const [city, setCity] = useState("");
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; warning?: boolean; message: string } | null>(null);
  const [last, setLast] = useState<ReceivingScan | null>(null);
  const [filters, setFilters] = useState<Filters>(() => ({ carrier: "all", city: "all", period: "today", day: bahiaDay(new Date()) }));
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [cafAwb, setCafAwb] = useState("");
  useEffect(() => { const t = setTimeout(() => setTerm(search), 300); return () => clearTimeout(t); }, [search]);
  const query = useQuery({ ...receivingQuery({ ...filters, search: term }), placeholderData: (prev) => prev });
  useEffect(() => {
    scanner.current = sessionStorage.getItem("blink-receiving-scanner") || crypto.randomUUID();
    sessionStorage.setItem("blink-receiving-scanner", scanner.current);
    const t = setInterval(() => setFilters((f) => ({ ...f, day: bahiaDay(new Date()) })), 60_000);
    return () => clearInterval(t);
  }, []);
  const selected = CARRIERS.find((c) => c.id === carrier);
  async function scan(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    await sound.activate();
    if (carrier === "total_express" && (!tripId || !isCafAwb(code))) {
      lock.current = false; sound.play(false);
      setNotice({ error: true, message: !tripId ? "Carregue as CAFs e selecione uma viagem antes de bipar." : "Código incorreto: bipe o AWB, não o CEP, a NF ou o número da CAF." }); input.current?.focus(); input.current?.select(); return;
    }
    const error = validateReceiving(carrier, city, code);
    if (error) { lock.current = false; sound.play(false); setNotice({ error: true, message: error }); input.current?.focus(); return; }
    if (!scanner.current || !user.email) { lock.current = false; sound.play(false); setNotice({ error: true, message: "Sua sessão não está pronta. Reabra a tela e tente novamente; a leitura foi mantida." }); return; }
    setSaving(true); setNotice(null);
    try {
      if (carrier === "total_express") {
        const result = await submitCaf(tripId, code, city, scanner.current, sound.play);
        const feedback = cafFeedback(result.status);
        if (result.status !== "invalid") setCafAwb(result.scan?.code ?? code.trim().toUpperCase());
        if (result.status === "success") {
          setCode(""); setNotice({ error: false, message: `${result.scan?.code ?? code} conferido e recebido em ${city}.` });
          void qc.invalidateQueries({ queryKey: ["receiving"] });
        } else {
          setNotice({ error: feedback.error, warning: feedback.warning, message: result.status === "outside" ? `${code}: AWB fora desta viagem. Não registrado.` : result.status === "duplicate" ? `${code}: AWB já recebido${result.scan ? ` em ${result.scan.city}, ${bahiaTime(result.scan.scanned_at, true)}` : ""}. Nenhuma nova leitura.` : result.status === "city" ? `Cidade incorreta. Este AWB pertence a ${result.city ?? "outra cidade"}. Não registrado.` : result.status === "closed" ? "Viagem finalizada. Selecione uma viagem aberta." : "Código incorreto. Bipe o AWB, não CEP ou NF." });
        }
        return;
      }
      const result = await submitReceiving({ carrier, city, code, scanned_by: user.id, scanned_by_email: user.email, scanner_id: scanner.current }, sound.play);
      if (result.duplicate) {
        setNotice({ error: true, message: `${result.row.code} já foi recebido em ${result.row.city}, em ${bahiaTime(result.row.scanned_at, true)}, por ${result.row.scanned_by_email}. Nenhuma nova leitura foi criada.` });
      } else {
        setCode(""); setLast(result.row);
        setNotice({ error: false, message: `${result.row.code} recebido em ${result.row.city} às ${bahiaTime(result.row.scanned_at)}.` });
        void qc.invalidateQueries({ queryKey: ["receiving"] });
      }
    } catch {
      setNotice({ error: true, message: "Não foi possível confirmar a gravação. A leitura foi mantida: confira a conexão e tente novamente. Se já foi salva, a nova tentativa mostrará o registro anterior." });
    } finally {
      lock.current = false; setSaving(false);
      requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); });
    }
  }
  async function download() {
    setExporting(true);
    try { const { rows } = await fetchReceiving({ ...filters, search: term }, true); exportXlsx(`blink-recebimentos-${filters.day}.xlsx`, receivingSheets(rows, "day", await fetchReceivingCafColumns(rows))); }
    catch { toast.error("Não foi possível exportar. Nenhuma planilha parcial foi gerada; tente novamente."); }
    finally { setExporting(false); }
  }
  const rows = query.data?.rows ?? [];
  const totalCodes = rows.filter((r) => r.carrier === "total_express").map((r) => r.code);
  const links = useQuery({ queryKey: ["receiving", "caf-links", totalCodes], enabled: totalCodes.length > 0, staleTime: 30_000, queryFn: () => fetchCafLinks(totalCodes), placeholderData: (prev) => prev });
  const searched = normalizeCode(term);
  const searchedRow = rows.find((r) => r.carrier === "total_express" && r.code === searched);
  const cafCells = (r: ReceivingScan) => {
    if (r.carrier !== "total_express") return ["—", "", "", ""];
    const l = links.data?.get(r.code);
    return l ? [l.caf ?? "", l.recipient ?? "", l.address ?? "", l.weight ?? ""] : [links.isPending ? "…" : NO_CAF, "", "", ""];
  };
  const setView = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const viewCarrier = (id: string) => { const c = CARRIERS.find((x) => x.id === id)?.id ?? "all"; setFilters((f) => ({ ...f, carrier: c, city: citiesFor(c).includes(f.city) ? f.city : "all" })); };
  const cell = "border-r border-b px-2 py-0 h-9 whitespace-nowrap";
  return <Shell email={user.email ?? ""} title="Recebimento" subtitle="Entrada de pacotes por cidade">
    <div className={`flex min-w-0 flex-col gap-2 ${notice?.error && carrier === "total_express" ? "bg-destructive/15 ring-2 ring-destructive" : notice?.warning ? "bg-warning/15 ring-2 ring-warning" : ""}`}>
      {carrier === "total_express" && <CafReceiving tripId={tripId} onTrip={setTripId} />}
      <form aria-label="Bipagem de recebimento" onSubmit={scan} onPointerDown={() => void sound.activate()} onKeyDown={() => void sound.activate()} className="grid grid-cols-2 items-end gap-2 rounded-md border bg-card p-2 md:grid-cols-[10rem_11rem_minmax(0,1fr)_auto_auto]">
        <fieldset disabled={saving} className="contents">
          <ReceivingSelect label="Transportadora" value={carrier} options={CARRIERS} onChange={(v) => { const next = CARRIERS.find((c) => c.id === v)?.id; if (next) { setCarrier(next); if (!citiesFor(next).includes(city)) setCity(""); } }} />
          <ReceivingSelect label="Cidade deste recebimento" value={city} options={citiesFor(carrier).map((name) => ({ id: name, name }))} onChange={(v) => { setCity(v); input.current?.focus(); }} />
          <label className="col-span-2 min-w-0 space-y-1.5 text-xs font-medium md:col-span-1">{selected?.codeLabel ?? "Código"}<Input ref={input} autoFocus aria-label="Código de recebimento" value={code} onChange={(e) => setCode(e.target.value)} placeholder={selected?.hint} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="font-mono" disabled={saving} required maxLength={120} /></label>
          <Button type="submit" disabled={saving || !city || !code.trim() || (carrier === "total_express" && (!tripId || !!caf.data?.finalized_at))}><ScanLine />{saving ? "Salvando…" : "Receber"}</Button>
        </fieldset>
        <Button type="button" variant="ghost" onClick={sound.toggle} aria-pressed={sound.enabled}>{sound.enabled ? <Volume2 /> : <VolumeX />}{sound.enabled ? sound.ready ? "Som ligado" : "Ativar som" : "Som desligado"}</Button>
      </form>
      {carrier === "total_express" && cafAwb && <CafAwbCard awb={cafAwb} />}
      <div className="min-h-5 text-xs" aria-live="polite">
        {saving ? <p role="status" className="text-muted-foreground">Salvando… aguardando confirmação.</p> : notice ? <p role={notice.error || notice.warning ? "alert" : "status"} className={`break-words ${notice.error ? "text-destructive" : notice.warning ? "text-warning" : "text-primary"}`}>{notice.message}</p> : null}
      </div>
      <section aria-labelledby="receiving-feed-title" className="min-w-0 overflow-hidden rounded-md border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 p-2">
          <h2 id="receiving-feed-title" className="text-sm font-semibold">Recebimentos ao vivo</h2>
          <span role="status" className="flex items-center gap-1 text-xs"><span className={`size-2 rounded-full ${live ? "bg-success" : "bg-muted-foreground"}`} />{live ? "Ao vivo" : "Reconectando…"}</span>
          <span className="text-xs text-muted-foreground">{query.data ? `${rows.length} de ${query.data.total} recebidos` : "—"}{last ? ` · Última bipagem aqui ${bahiaTime(last.scanned_at)}` : ""}</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <CompactSelect label="Período" value={filters.period} options={RECEIVING_PERIODS} onChange={(period) => setView({ period })} />
            <CompactSelect label="Transportadora para visualizar" value={filters.carrier} options={[{ id: "all", name: "Todas transp." }, ...CARRIERS]} onChange={viewCarrier} />
            <CompactSelect label="Cidade para visualizar" value={filters.city} options={[{ id: "all", name: "Todas as cidades" }, ...citiesFor(filters.carrier).map((n) => ({ id: n, name: n }))]} onChange={(c) => setView({ city: c })} />
            <div className="relative"><Search className="pointer-events-none absolute left-2 top-2 size-4 text-muted-foreground" /><Input aria-label="Buscar código" placeholder="Buscar código" value={search} onChange={(e) => setSearch(e.target.value)} className="h-8 w-40 pl-7 font-mono text-xs" /></div>
            <Button variant="outline" size="icon" className="size-8" aria-label="Atualizar recebimentos" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw /></Button>
            <Button variant="outline" size="sm" onClick={download} disabled={exporting}><Download />{exporting ? "Exportando…" : "Exportar"}</Button>
          </div>
        </div>
        {searched.length >= 8 && isCafAwb(searched) && <div className="border-b p-2"><CafAwbCard awb={searched} fallbackReceivedAt={searchedRow?.scanned_at ?? null} quiet={!searchedRow} /></div>}
        {searched.length >= 8 && <div className="empty:hidden border-b p-2"><CodeLabels code={searched} /></div>}
        <div className="h-[calc(100vh-330px)] min-h-[420px] overflow-auto">
          {query.isPending ? <p className="py-12 text-center text-sm" role="status">Carregando recebimentos…</p> : query.isError ? <div role="alert" className="p-6 text-sm"><p>Não foi possível carregar a tabela. Verifique a conexão.</p><Button variant="outline" size="sm" className="mt-2" onClick={() => void query.refetch()}>Tentar novamente</Button></div> :
          <table className="w-full min-w-[1280px] border-separate border-spacing-0 text-sm">
            <thead className="sticky top-0 z-10 bg-muted text-left text-xs font-semibold"><tr>{["#", "Horário", "Cidade", "Transportadora", "BR / AWB / Código", "CAF", "Destinatário", "Endereço", "Peso", "Bipado por"].map((h, i) => <th key={h} scope="col" className={`${cell} ${i === 0 ? "w-12 text-center text-muted-foreground" : ""}`}>{h}</th>)}</tr></thead>
            <tbody>{rows.length ? rows.map((r, i) => <tr key={r.id} className={recent.has(r.id) ? "bg-accent/25 transition-colors" : i % 2 ? "bg-muted/30" : ""}>
              <td className={`${cell} text-center text-xs text-muted-foreground`}>{i + 1}</td>
              <td className={`${cell} font-mono`}>{bahiaTime(r.scanned_at)} <span className="text-xs text-muted-foreground">{bahiaDay(r.scanned_at).split("-").reverse().join("/")}</span></td>
              <td className={cell}><button type="button" className="hover:underline" title="Filtrar esta cidade" onClick={() => setView({ city: r.city })}>{r.city}</button></td>
              <td className={cell}><button type="button" className="hover:underline" title="Filtrar esta transportadora" onClick={() => viewCarrier(r.carrier)}>{carrierName(r.carrier)}</button></td>
              <td className={`${cell} font-mono font-semibold`}>{r.code}</td>
              {cafCells(r).map((v, n) => <td key={n} className={`${cell} max-w-72 truncate text-xs`} title={v}>{v}</td>)}
              <td className={`${cell} text-xs`}>{r.scanned_by_email}</td>
            </tr>) : <tr><td colSpan={10} className="py-12 text-center text-sm text-muted-foreground">Nenhum recebimento para os filtros selecionados.</td></tr>}</tbody>
          </table>}
        </div>
      </section>
    </div>
  </Shell>;
}

function CompactSelect({ label, value, options, onChange }: { label: string; value: string; options: readonly { id: string; name: string }[]; onChange: (v: string) => void }) {
  return <Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label} className="h-8 w-auto min-w-28 text-xs"><SelectValue /></SelectTrigger><SelectContent>{options.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent></Select>;
}
