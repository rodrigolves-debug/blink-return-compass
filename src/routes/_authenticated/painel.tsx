import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  CARRIERS, CATEGORIES, exportXlsx, fmtDate, fullRows, journeyType, normalizeCode, sheetRows, validateCode,
  type Carrier, type Category, type PackageRow,
} from "@/lib/returns";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => ({
    meta: [
      { title: "Painel de retornos — Blink" },
      { name: "description", content: "Bipagem e controle de devoluções por transportadora." },
      { property: "og:title", content: "Painel de retornos — Blink" },
      { property: "og:description", content: "Bipagem e controle de devoluções por transportadora." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Painel,
});

const CAT_STYLE: Record<Category, string> = {
  devolucao: "bg-cat-devolucao",
  pudo: "bg-cat-pudo",
  duplicado: "bg-cat-duplicado",
  avaria: "bg-cat-avaria",
};

async function fetchAll(carrier: Carrier): Promise<PackageRow[]> {
  const out: PackageRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("packages")
      .select("id,code,carrier,category,status,district,weight_kg,notes,created_at,created_by_email,returned_at,returned_by_email,batch_id")
      .eq("carrier", carrier)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .range(from, from + 999);
    if (error) throw error;
    out.push(...(data as PackageRow[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

function Painel() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [carrier, setCarrier] = useState<Carrier>("shopee");
  const [view, setView] = useState<"pacotes" | "lotes">("pacotes");

  const pkgs = useQuery({ queryKey: ["packages", carrier], queryFn: () => fetchAll(carrier) });

  useEffect(() => {
    const ch = supabase
      .channel(`pkgs-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "packages" }, () => {
        qc.invalidateQueries({ queryKey: ["packages"] });
        qc.invalidateQueries({ queryKey: ["counts"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [qc]);

  const counts = useQuery({
    queryKey: ["counts"],
    queryFn: async () => {
      const res: Record<string, number> = {};
      await Promise.all(CARRIERS.map(async (c) => {
        const { count } = await supabase.from("packages").select("id", { count: "exact", head: true })
          .eq("carrier", c.id).eq("status", "pendente").is("archived_at", null);
        res[c.id] = count ?? 0;
      }));
      return res;
    },
  });

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen">
      <header className="bg-primary text-primary-foreground">
        <div className="stripe-tape h-1.5" />
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-sm bg-accent font-mono font-bold text-accent-foreground">B</span>
            <div className="leading-tight">
              <div className="font-semibold">Blink Retornos</div>
              <div className="font-mono text-[11px] uppercase tracking-widest text-primary-foreground/60">Doca de devolução</div>
            </div>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden font-mono text-primary-foreground/70 sm:inline">{user.email}</span>
            <Button size="sm" variant="secondary" onClick={signOut}>Sair</Button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-1 px-6">
          {CARRIERS.map((c) => (
            <button
              key={c.id}
              onClick={() => setCarrier(c.id)}
              className={`flex items-center gap-2 rounded-t-md px-5 py-3 text-sm font-semibold transition-colors ${carrier === c.id ? "bg-background text-foreground" : "text-primary-foreground/70 hover:text-primary-foreground"}`}
            >
              {c.name}
              <span className={`rounded-sm px-1.5 py-0.5 font-mono text-[11px] ${carrier === c.id ? "bg-accent text-accent-foreground" : "bg-sidebar-accent"}`}>
                {counts.data?.[c.id] ?? "–"}
              </span>
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        <Scanner key={carrier} carrier={carrier} userEmail={user.email ?? ""} existing={pkgs.data ?? []} />
        <div className="flex gap-2 border-b">
          {(["pacotes", "lotes"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${view === v ? "border-accent text-foreground" : "border-transparent text-muted-foreground"}`}>
              {v === "pacotes" ? "Pacotes" : "Folhas geradas"}
            </button>
          ))}
        </div>
        {view === "pacotes" ? (
          <PackageList carrier={carrier} rows={pkgs.data ?? []} loading={pkgs.isLoading} userEmail={user.email ?? ""} />
        ) : (
          <Batches carrier={carrier} />
        )}
      </main>
    </div>
  );
}

function Scanner({ carrier, userEmail, existing }: { carrier: Carrier; userEmail: string; existing: PackageRow[] }) {
  const qc = useQueryClient();
  const meta = CARRIERS.find((c) => c.id === carrier)!;
  const [category, setCategory] = useState<Category>("devolucao");
  const [code, setCode] = useState("");
  const [district, setDistrict] = useState("");
  const [weight, setWeight] = useState("");
  const [notes, setNotes] = useState("");
  const [last, setLast] = useState<{ code: string; cat: Category; at: number }[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, [category]);

  const add = useMutation({
    mutationFn: async (c: string) => {
      const w = weight ? Number(weight.replace(",", ".")) : null;
      const { error } = await supabase.from("packages").insert({
        code: c, carrier, category,
        district: district.trim().slice(0, 80) || null,
        weight_kg: w !== null && Number.isFinite(w) ? w : null,
        notes: notes.trim().slice(0, 300) || null,
        created_by_email: userEmail,
      });
      if (error) throw error;
    },
    onSuccess: (_, c) => {
      setLast((l) => [{ code: c, cat: category, at: Date.now() }, ...l].slice(0, 6));
      setCode(""); setNotes("");
      toast.success(`${c} salvo em ${CATEGORIES.find((x) => x.id === category)!.name}`);
      qc.invalidateQueries({ queryKey: ["packages", carrier] });
      qc.invalidateQueries({ queryKey: ["counts"] });
    },
    onError: (e: { code?: string; message?: string }) => {
      toast.error(e.code === "23505" ? "Esse código já foi bipado nesta categoria" : `Não salvou: ${e.message ?? "erro"}`);
    },
    onSettled: () => inputRef.current?.focus(),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = normalizeCode(code);
    const err = validateCode(carrier, c);
    if (err) { toast.error(err); return; }
    const other = existing.find((p) => p.code === c && p.category !== category);
    if (other) toast.warning(`Atenção: ${c} já está em ${CATEGORIES.find((x) => x.id === other.category)!.name}`);
    add.mutate(c);
  }

  return (
    <section className="grid gap-6 rounded-md border bg-card p-6 lg:grid-cols-[1fr_280px]">
      <div>
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-bold">Bipar pacote · {meta.name}</h2>
          <span className="font-mono text-xs text-muted-foreground">leitor ou digitação + Enter</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" onClick={() => setCategory(c.id)} title={c.desc}
              className={`rounded-md border-2 p-3 text-left transition-all ${category === c.id ? "border-foreground bg-secondary" : "border-transparent bg-muted hover:bg-secondary"}`}>
              <div className="flex items-center gap-2 font-semibold"><span className={`h-2.5 w-2.5 rounded-full ${CAT_STYLE[c.id]}`} />{c.name}</div>
              <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">{c.desc}</div>
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 rounded-sm bg-primary px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary-foreground">{meta.codeLabel}</span>
              <Input ref={inputRef} value={code} onChange={(e) => setCode(e.target.value)} placeholder={meta.hint}
                className="h-14 pl-16 font-mono text-base sm:text-lg uppercase tracking-wider" autoComplete="off" spellCheck={false} />
            </div>
            <Button type="submit" className="h-14 px-4 sm:px-8" disabled={add.isPending || !code.trim()}>Salvar</Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="Cidade (opcional, fica fixa)" />
            <Input value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="Peso kg (opcional)" inputMode="decimal" />
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Observação (ex.: vazando)" />
          </div>
        </form>
      </div>
      <aside className="rounded-md bg-muted p-4">
        <div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Últimos bipados</div>
        <ul className="mt-3 space-y-1.5">
          {last.length === 0 && <li className="text-sm text-muted-foreground">Nada ainda neste turno.</li>}
          {last.map((l) => (
            <li key={l.at} className="animate-flash flex items-center gap-2 rounded-sm px-1 font-mono text-sm">
              <span className={`h-2 w-2 shrink-0 rounded-full ${CAT_STYLE[l.cat]}`} />{l.code}
            </li>
          ))}
        </ul>
      </aside>
    </section>
  );
}

function PackageList({ carrier, rows, loading, userEmail }: { carrier: Carrier; rows: PackageRow[]; loading: boolean; userEmail: string }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<"pendente" | "devolvido" | "todos">("pendente");
  const [cat, setCat] = useState<Category | "todas">("todas");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const carrierName = CARRIERS.find((c) => c.id === carrier)!.name;

  const filtered = useMemo(() => {
    const s = normalizeCode(q);
    return rows.filter((r) =>
      (status === "todos" || r.status === status) && (cat === "todas" || r.category === cat) && (!s || r.code.includes(s)));
  }, [rows, status, cat, q]);

  const pending = rows.filter((r) => r.status === "pendente");
  const stats = CATEGORIES.map((c) => ({ ...c, n: pending.filter((r) => r.category === c.id).length }));
  const today = rows.filter((r) => new Date(r.created_at).toDateString() === new Date().toDateString()).length;

  const toReturn = (sel.size ? pending.filter((r) => sel.has(r.id)) : pending).filter((r) => journeyType(r.category));

  const genSheet = useMutation({
    mutationFn: async () => {
      if (!toReturn.length) throw new Error("Nenhum pacote para devolver");
      const label = `${carrierName} ${fmtDate(new Date().toISOString())}`;
      const { data: batch, error } = await supabase.from("return_batches")
        .insert({ carrier, label, package_count: toReturn.length, created_by_email: userEmail }).select().single();
      if (error) throw error;
      const ids = toReturn.map((r) => r.id);
      for (let i = 0; i < ids.length; i += 200) {
        const { error: e2 } = await supabase.from("packages")
          .update({ status: "devolvido", batch_id: batch.id, returned_at: new Date().toISOString(), returned_by_email: userEmail })
          .in("id", ids.slice(i, i + 200));
        if (e2) throw e2;
      }
      exportXlsx(`folha-devolucao-${carrier}-${batch.created_at.slice(0, 10)}.xlsx`, [{ name: "Folha de devolução", rows: sheetRows(toReturn) }]);
      return toReturn.length;
    },
    onSuccess: (n) => {
      toast.success(`Folha gerada com ${n} pacotes`);
      setSel(new Set());
      qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const settle = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("packages").update({ status: "devolvido", returned_at: new Date().toISOString(), returned_by_email: userEmail }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Baixa registrada"); qc.invalidateQueries(); },
  });

  const undo = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("packages").update({ status: "pendente", returned_at: null, returned_by_email: null, batch_id: null }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Voltou para pendente"); qc.invalidateQueries(); },
  });

  const archive = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("packages").update({ archived_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Registro arquivado (continua no histórico)"); qc.invalidateQueries(); },
  });

  function toggle(id: string) {
    setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {stats.map((s) => (
          <div key={s.id} className="rounded-md border bg-card p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><span className={`h-2 w-2 rounded-full ${CAT_STYLE[s.id]}`} />{s.name} pendentes</div>
            <div className="mt-1 font-mono text-3xl font-semibold">{s.n}</div>
          </div>
        ))}
        <div className="rounded-md border bg-primary p-4 text-primary-foreground">
          <div className="text-xs font-medium text-primary-foreground/70">Bipados hoje</div>
          <div className="mt-1 font-mono text-3xl font-semibold">{today}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar código…" className="w-56 font-mono" />
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="h-9 rounded-md border bg-card px-3 text-sm">
          <option value="pendente">Pendentes</option><option value="devolvido">Devolvidos</option><option value="todos">Todos</option>
        </select>
        <select value={cat} onChange={(e) => setCat(e.target.value as typeof cat)} className="h-9 rounded-md border bg-card px-3 text-sm">
          <option value="todas">Todas categorias</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={() => exportXlsx(`${carrier}-${new Date().toISOString().slice(0, 10)}.xlsx`, [
            { name: "Lista", rows: fullRows(filtered) },
            ...CATEGORIES.map((c) => ({ name: c.name, rows: fullRows(filtered.filter((r) => r.category === c.id)) })),
          ])}>Exportar planilha</Button>
          <Button onClick={() => setConfirm(true)} disabled={!toReturn.length}>
            Gerar folha de devolução ({toReturn.length})
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-md border bg-card">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="w-10 p-3" />
              <th className="p-3">Código</th><th className="p-3">Categoria</th><th className="p-3">Cidade</th>
              <th className="p-3">Bipado</th><th className="p-3">Status</th><th className="p-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">Carregando…</td></tr>}
            {!loading && filtered.length === 0 && <tr><td colSpan={7} className="p-10 text-center text-muted-foreground">Nenhum pacote aqui.</td></tr>}
            {filtered.slice(0, 500).map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-3">{r.status === "pendente" && r.category !== "avaria" && <Checkbox checked={sel.has(r.id)} onCheckedChange={() => toggle(r.id)} />}</td>
                <td className="p-3 font-mono font-medium">{r.code}{r.notes && <div className="font-sans text-xs text-muted-foreground">{r.notes}</div>}</td>
                <td className="p-3"><span className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${CAT_STYLE[r.category]}`} />{CATEGORIES.find((c) => c.id === r.category)!.name}</span></td>
                <td className="p-3 text-muted-foreground">{r.district ?? "—"}</td>
                <td className="p-3 font-mono text-xs text-muted-foreground">{fmtDate(r.created_at)}<div>{r.created_by_email}</div></td>
                <td className="p-3">
                  {r.status === "devolvido"
                    ? <span className="rounded-sm bg-success px-2 py-0.5 text-xs font-semibold text-success-foreground">Devolvido</span>
                    : <span className="rounded-sm bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">Pendente</span>}
                </td>
                <td className="space-x-1 p-3 text-right">
                  {r.status === "pendente" && r.category === "avaria" && <Button size="sm" variant="outline" onClick={() => settle.mutate(r.id)}>Dar baixa</Button>}
                  {r.status === "devolvido" && <Button size="sm" variant="ghost" onClick={() => undo.mutate(r.id)}>Desfazer</Button>}
                  <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => archive.mutate(r.id)}>Arquivar</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length > 500 && <div className="border-t p-3 text-center text-xs text-muted-foreground">Mostrando 500 de {filtered.length} — use a busca ou exporte a planilha para ver todos.</div>}
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Gerar folha de devolução?</AlertDialogTitle>
            <AlertDialogDescription>
              {toReturn.length} pacotes {sel.size ? "selecionados" : "pendentes"} da {carrierName} serão marcados como devolvidos e a planilha será baixada
              (PUDO → Forward, Devolução → Return, Duplicado → DUPLICADA). Avarias não entram na folha.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => genSheet.mutate()}>Gerar e baixar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function Batches({ carrier }: { carrier: Carrier }) {
  const batches = useQuery({
    queryKey: ["batches", carrier],
    queryFn: async () => {
      const { data, error } = await supabase.from("return_batches").select("*").eq("carrier", carrier).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });

  async function download(id: string, date: string) {
    const { data, error } = await supabase.from("packages")
      .select("id,code,carrier,category,status,district,weight_kg,notes,created_at,created_by_email,returned_at,returned_by_email,batch_id")
      .eq("batch_id", id);
    if (error) { toast.error("Não foi possível baixar"); return; }
    exportXlsx(`folha-devolucao-${carrier}-${date.slice(0, 10)}.xlsx`, [{ name: "Folha de devolução", rows: sheetRows(data as PackageRow[]) }]);
  }

  return (
    <div className="overflow-hidden rounded-md border bg-card">
      {batches.data?.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">Nenhuma folha gerada ainda.</div>}
      <ul>
        {batches.data?.map((b) => (
          <li key={b.id} className="flex items-center justify-between border-t p-4 first:border-t-0">
            <div>
              <div className="font-semibold">{b.label}</div>
              <div className="font-mono text-xs text-muted-foreground">{b.package_count} pacotes · {b.created_by_email}</div>
            </div>
            <Button size="sm" variant="outline" onClick={() => download(b.id, b.created_at)}>Baixar de novo</Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
