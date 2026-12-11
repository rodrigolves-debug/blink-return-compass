import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type FormEvent } from "react";
import { Archive, Download, Folder, Plus, Tag } from "lucide-react";
import { toast } from "sonner";
import { Shell, headMeta } from "@/components/app/Shell";
import { CafAwbCard } from "@/components/app/CafReceiving";
import { CodeLabels } from "@/components/app/CodeLabels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CARRIERS, exportXlsx, normalizeCode, type Carrier } from "@/lib/returns";
import { bahiaTime } from "@/lib/receiving";
import { isCafAwb, NO_CAF, type CafLink } from "@/lib/caf";
import { fetchCafLinks } from "@/lib/caf.data";
import { LABEL_COLORS, labelCodeInput, labelDot, labelSheets, labelTree, type LabelCode, type LabelColor } from "@/lib/labels";
import { LABELS_KEY, addLabelCode, archiveLabelItem, createFolder, createLabel, labelsQuery } from "@/lib/labels.data";

export const Route = createFileRoute("/_authenticated/etiquetas")({
  validateSearch: (s: Record<string, unknown>): { etiqueta?: string } => (typeof s["etiqueta"] === "string" ? { etiqueta: s["etiqueta"] } : {}),
  head: () => headMeta("Etiquetas — Blink Retornos", "Etiquetas para marcar AWBs e códigos, organizadas em pastas."),
  component: Page,
});

const message = (e: unknown, dup: string) => {
  const err = e as { code?: string; message?: string };
  return err.code === "23505" ? dup : `Não salvou: ${err.message ?? "erro"}`;
};
const carrierName = (c: Carrier) => CARRIERS.find((x) => x.id === c)?.name ?? c;
const cafColumns = (links: ReadonlyMap<string, CafLink>) => (c: LabelCode) => {
  if (c.carrier !== "total_express") return { CAF: "", Cidade: "", Destinatário: "", "Endereço completo": "", Peso: "" };
  const l = links.get(c.code);
  return { CAF: l?.caf ?? NO_CAF, Cidade: l?.city ?? "", Destinatário: l?.recipient ?? "", "Endereço completo": l?.address ?? "", Peso: l?.weight ?? "" };
};

function Page() {
  const { user } = Route.useRouteContext();
  const { etiqueta } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const q = useQuery(labelsQuery);
  const [folderName, setFolderName] = useState("");
  const [draft, setDraft] = useState<Record<string, { name: string; color: LabelColor }>>({});
  const [carrier, setCarrier] = useState<Carrier>("total_express");
  const [code, setCode] = useState("");
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);

  const data = q.data;
  const tree = useMemo(() => (data ? labelTree(data.folders, data.labels, data.codes) : []), [data]);
  const selected = data?.labels.find((l) => l.id === etiqueta);
  const selectedFolder = selected && data?.folders.find((f) => f.id === selected.folder_id);
  const rows = useMemo(() => (data && selected ? data.codes.filter((c) => c.label_id === selected.id) : []), [data, selected]);
  const totalCodes = rows.filter((r) => r.carrier === "total_express").map((r) => r.code).sort();
  const links = useQuery({ queryKey: [...LABELS_KEY, "caf", totalCodes], enabled: totalCodes.length > 0, staleTime: 30000, queryFn: () => fetchCafLinks(totalCodes) });

  const refresh = () => qc.invalidateQueries({ queryKey: LABELS_KEY });
  const select = (id: string | undefined) => void navigate({ search: id ? { etiqueta: id } : {}, replace: true });

  const addFolder = useMutation({ mutationFn: () => createFolder(folderName), onSuccess: () => { setFolderName(""); toast.success("Pasta criada"); return refresh(); }, onError: (e) => toast.error(message(e, "Já existe uma pasta com esse nome")) });
  const addLabel = useMutation({ mutationFn: (v: { folder: string; name: string; color: LabelColor }) => createLabel(v.folder, v.name, v.color), onSuccess: async (id, v) => { setDraft((d) => ({ ...d, [v.folder]: { name: "", color: v.color } })); toast.success("Etiqueta criada"); await refresh(); select(id); }, onError: (e) => toast.error(message(e, "Essa pasta já tem uma etiqueta com esse nome")) });
  const addCode = useMutation({ mutationFn: (v: { label: string; carrier: Carrier; code: string }) => addLabelCode(v.label, v.carrier, v.code), onSuccess: (_d, v) => { setCode(""); toast.success(`${v.code} etiquetado`); return refresh(); }, onError: (e) => toast.error(message(e, "Esse código já está nessa etiqueta")) });
  const archive = useMutation({ mutationFn: (v: { table: "label_folders" | "labels" | "label_codes"; id: string }) => archiveLabelItem(v.table, v.id), onSuccess: () => { toast.success("Arquivado"); return refresh(); }, onError: (e) => toast.error(message(e, "Não foi possível arquivar")) });

  function submitFolder(e: FormEvent) { e.preventDefault(); if (folderName.trim()) addFolder.mutate(); }
  function submitLabel(e: FormEvent, folder: string) { e.preventDefault(); const d = draft[folder]; if (d?.name.trim()) addLabel.mutate({ folder, name: d.name, color: d.color }); }
  function submitCode(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    const r = labelCodeInput(carrier, code);
    if (r.error) { toast.error(r.error); return; }
    addCode.mutate({ label: selected.id, carrier, code: r.code });
  }
  async function exportAll() {
    if (!data) return;
    setExporting(true);
    try {
      const all = await fetchCafLinks(data.codes.filter((c) => c.carrier === "total_express").map((c) => c.code));
      exportXlsx("etiquetas.xlsx", labelSheets(data.folders, data.labels, data.codes, cafColumns(all)));
    } catch { toast.error("Não foi possível exportar as etiquetas"); }
    finally { setExporting(false); }
  }
  const found = normalizeCode(search);

  return (
    <Shell email={user.email ?? ""} title="Etiquetas" subtitle="Marque AWBs e códigos com etiquetas, organizadas em pastas.">
      <section aria-label="Buscar código" className="space-y-2 rounded-md border bg-card p-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Input aria-label="Buscar AWB ou código" placeholder="Buscar AWB ou código para ver as etiquetas" value={search} onChange={(e) => setSearch(e.target.value)} className="h-11 font-mono" />
          <Button variant="outline" className="h-11" disabled={!data?.codes.length || exporting} onClick={exportAll}><Download aria-hidden="true" />{exporting ? "Exportando…" : "Exportar"}</Button>
        </div>
        {found.length >= 3 && <CodeLabels code={found} empty={`${found} não tem etiqueta.`} />}
        {found.length >= 8 && isCafAwb(found) && <CafAwbCard awb={found} quiet />}
      </section>

      {q.isPending && <p className="text-sm text-muted-foreground">Carregando etiquetas…</p>}
      {q.isError && <p role="alert" className="text-sm text-destructive">Não foi possível carregar as etiquetas.</p>}

      {data && <div className="grid gap-4 md:grid-cols-[19rem_minmax(0,1fr)]">
        <section aria-label="Pastas" className="space-y-3">
          <form onSubmit={submitFolder} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Input aria-label="Nome da nova pasta" placeholder="Nova pasta" maxLength={60} value={folderName} onChange={(e) => setFolderName(e.target.value)} className="h-11" />
            <Button type="submit" className="h-11" disabled={!folderName.trim() || addFolder.isPending}><Plus aria-hidden="true" />Criar</Button>
          </form>
          {!tree.length && <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Crie a primeira pasta, por exemplo “Pendências”, e depois as etiquetas dentro dela.</p>}
          {tree.map((f) => {
            const d = draft[f.id] ?? { name: "", color: "azul" as LabelColor };
            return <div key={f.id} role="group" aria-label={`Pasta ${f.name}`} className="rounded-md border bg-card">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b px-3 py-2">
                <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold"><Folder aria-hidden="true" className="size-4 shrink-0 text-accent" /><span className="truncate">{f.name}</span></h2>
                <Button variant="ghost" size="icon" aria-label={`Arquivar pasta ${f.name}`} title="Arquivar pasta" disabled={archive.isPending}
                  onClick={() => { if (window.confirm(`Arquivar a pasta “${f.name}” e suas etiquetas? Nada é apagado.`)) { archive.mutate({ table: "label_folders", id: f.id }); if (selected?.folder_id === f.id) select(undefined); } }}><Archive aria-hidden="true" /></Button>
              </div>
              <ul className="p-1.5">
                {f.labels.map((l) => <li key={l.id}>
                  <Button variant="ghost" type="button" onClick={() => select(l.id)} aria-current={l.id === etiqueta ? "true" : undefined}
                    className={`grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded px-2 text-left text-sm hover:bg-muted ${l.id === etiqueta ? "bg-muted font-semibold" : ""}`}>
                    <span aria-hidden="true" className={`size-2.5 rounded-full ${labelDot(l.color)}`} /><span className="truncate">{l.name}</span><span className="font-mono text-xs text-muted-foreground">{l.count}</span>
                  </Button>
                </li>)}
                {!f.labels.length && <li className="px-2 py-1 text-xs text-muted-foreground">Sem etiquetas nesta pasta.</li>}
              </ul>
              <form onSubmit={(e) => submitLabel(e, f.id)} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-1.5 border-t p-2">
                <Input aria-label={`Nova etiqueta em ${f.name}`} placeholder="Nova etiqueta" maxLength={60} value={d.name} onChange={(e) => setDraft((x) => ({ ...x, [f.id]: { ...d, name: e.target.value } }))} className="h-10" />
                <Select value={d.color} onValueChange={(v) => setDraft((x) => ({ ...x, [f.id]: { ...d, color: v as LabelColor } }))}>
                  <SelectTrigger aria-label={`Cor da nova etiqueta em ${f.name}`} className="h-10 w-14 px-2"><span aria-hidden="true" className={`size-3 rounded-full ${labelDot(d.color)}`} /><span className="sr-only"><SelectValue /></span></SelectTrigger>
                  <SelectContent>{LABEL_COLORS.map((c) => <SelectItem key={c.id} value={c.id}><span className="inline-flex items-center gap-2"><span aria-hidden="true" className={`size-2.5 rounded-full ${c.dot}`} />{c.name}</span></SelectItem>)}</SelectContent>
                </Select>
                <Button type="submit" variant="outline" size="icon" className="size-10" aria-label={`Criar etiqueta em ${f.name}`} disabled={!d.name.trim() || addLabel.isPending}><Plus aria-hidden="true" /></Button>
              </form>
            </div>;
          })}
        </section>

        <section aria-label="Códigos da etiqueta" className="min-w-0 rounded-md border bg-card">
          {!selected || !selectedFolder ? <p className="p-6 text-sm text-muted-foreground"><Tag aria-hidden="true" className="mb-2 size-5" />Escolha uma etiqueta para ver e adicionar AWBs.</p> : <>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b p-3">
              <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold"><span aria-hidden="true" className={`size-3 shrink-0 rounded-full ${labelDot(selected.color)}`} /><span className="truncate"><span className="font-normal text-muted-foreground">{selectedFolder.name} / </span>{selected.name}</span></h2>
              <Button variant="ghost" size="sm" disabled={archive.isPending} onClick={() => { if (window.confirm(`Arquivar a etiqueta “${selected.name}”? Nada é apagado.`)) { archive.mutate({ table: "labels", id: selected.id }); select(undefined); } }}><Archive aria-hidden="true" />Arquivar</Button>
            </div>
            <form onSubmit={submitCode} className="grid grid-cols-2 gap-2 border-b p-3 sm:grid-cols-[11rem_minmax(0,1fr)_auto]">
              <Select value={carrier} onValueChange={(v) => setCarrier(v as Carrier)}>
                <SelectTrigger aria-label="Transportadora" className="col-span-2 h-11 sm:col-span-1"><SelectValue /></SelectTrigger>
                <SelectContent>{CARRIERS.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
              <Input aria-label="Código para etiquetar" placeholder={`Bipe ou digite o ${CARRIERS.find((c) => c.id === carrier)?.codeLabel ?? "código"}`} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" className="h-11 min-w-0 font-mono" />
              <Button type="submit" className="h-11" disabled={!code.trim() || addCode.isPending}>{addCode.isPending ? "Salvando…" : "Etiquetar"}</Button>
            </form>
            {!rows.length ? <p className="p-6 text-sm text-muted-foreground">Nenhum código nesta etiqueta ainda.</p> : <div className="max-h-[60dvh] overflow-auto">
              <table className="w-full min-w-[760px] text-xs">
                <thead className="sticky top-0 bg-muted"><tr>{["Código", "Transportadora", "CAF", "Cidade", "Destinatário", "Etiquetado em", "Por", ""].map((h, i) => <th key={i} className="border-b p-2 text-left font-semibold">{h}</th>)}</tr></thead>
                <tbody>{rows.map((r) => {
                  const l = r.carrier === "total_express" ? links.data?.get(r.code) : undefined;
                  const noCaf = r.carrier === "total_express" && links.isSuccess && !l;
                  return <tr key={r.id} className="border-b">
                    <td className="p-2 font-mono font-medium">{r.code}</td><td className="p-2">{carrierName(r.carrier)}</td>
                    <td className="p-2">{noCaf ? NO_CAF : l?.caf ?? ""}</td><td className="p-2">{l?.city ?? ""}</td><td className="max-w-48 truncate p-2" title={l?.recipient ?? ""}>{l?.recipient ?? ""}</td>
                    <td className="p-2 whitespace-nowrap">{bahiaTime(r.created_at, true)}</td><td className="max-w-40 truncate p-2" title={r.created_by_email ?? ""}>{r.created_by_email}</td>
                    <td className="p-1 text-right"><Button variant="ghost" size="sm" aria-label={`Tirar etiqueta de ${r.code}`} disabled={archive.isPending} onClick={() => archive.mutate({ table: "label_codes", id: r.id })}>Tirar</Button></td>
                  </tr>;
                })}</tbody>
              </table>
            </div>}
          </>}
        </section>
      </div>}
    </Shell>
  );
}
