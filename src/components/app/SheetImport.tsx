import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { confirmImport } from "@/lib/imports.functions";
import { fetchByCodes } from "@/lib/data";
import { CARRIERS, RESULT_LABEL, checkSheet, exportXlsx, pnrConfirmed, readSheetFile, type Carrier, type SheetLine } from "@/lib/returns";

export const IMPORT_LABELS: Record<string, string> = {
  ...RESULT_LABEL, confirmado: "Confirmado nesta folha", pendente: "Ainda pendente",
};

export function SheetImport({ kind }: { kind: "soc" | "pnr" }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const confirm = useServerFn(confirmImport);
  const [carrier, setCarrier] = useState<Carrier>("shopee");
  const [file, setFile] = useState<{ id: string; name: string; base64: string; lines: SheetLine[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ id: string; reused: boolean; summary: Record<string, number> } | null>(null);
  const [group, setGroup] = useState<string>("");
  const pkgs = useQuery({ queryKey: ["import-preview", file?.id], queryFn: () => fetchByCodes(file?.lines.map((l) => l.code) ?? [], kind === "pnr"), enabled: Boolean(file) });
  const savedRows = useQuery({ queryKey: ["import-result", saved?.id], enabled: Boolean(saved), queryFn: async () => {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("sheet_import_rows").select("*").eq("import_id", saved?.id ?? "").order("row_number").range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) break;
    }
    return out.map((r) => ({ row: r.row_number, code: r.code ?? "", journey: r.journey_type, result: r.result, detail: r.detail ?? "" }));
  } });
  const preview = useMemo(() => {
    if (!file) return [];
    if (kind === "soc") return checkSheet(file.lines, pkgs.data ?? [], carrier);
    return file.lines.map((l) => ({ ...l,
      result: !l.code || (l.carrier && l.carrier !== carrier) ? "divergencia" : pnrConfirmed(l.code, carrier, pkgs.data ?? []) ? "enviado" : "pendente",
      detail: !l.code ? "Linha sem código" : l.carrier && l.carrier !== carrier ? "Transportadora divergente" : "Conciliação com confirmação de folha SOC",
    }));
  }, [file, pkgs.data, carrier, kind]);
  const rows = saved ? savedRows.data ?? [] : preview;
  const counts = saved ? saved.summary : rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.result]: (acc[r.result] ?? 0) + 1 }), {});
  const eligible = preview.filter((r) => r.result === "na_base" || r.result === "sem_comprovante").length;
  const mutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Escolha um arquivo");
      return confirm({ data: { id: file.id, kind, carrier, filename: file.name, base64: file.base64 } });
    },
    onSuccess: (result) => {
      setSaved(result); setGroup(""); qc.invalidateQueries();
      toast.success(result.reused ? "Esta folha já foi importada; nenhuma baixa repetida" : kind === "soc" ? `Importação confirmada: ${result.summary['confirmado'] ?? 0} pacotes` : "Folha PNR salva e conciliada");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function load(f: File | undefined) {
    if (!f) return;
    setFile(null); setSaved(null); setGroup(""); setBusy(true);
    try {
      if (f.size > 10_000_000) throw new Error("Arquivo maior que 10 MB");
      const parsed = await readSheetFile(f, kind);
      if (parsed.error) throw new Error(parsed.error);
      const bytes = new Uint8Array(await f.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      setFile({ id: crypto.randomUUID(), name: f.name, base64: btoa(binary), lines: parsed.lines });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  const displayed = rows.filter((r) => !group || r.result === group);
  return <section className="space-y-4">
    <div className="flex flex-wrap items-end gap-4 border-b pb-4">
      <label className="text-sm font-medium">Transportadora da folha
        <select aria-label="Transportadora da folha" value={carrier} disabled={mutation.isPending || Boolean(saved)} onChange={(e) => setCarrier(e.target.value as Carrier)} className="mt-1 block h-10 rounded-md border bg-card px-3">
          {CARRIERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="min-w-0 text-sm font-medium">{kind === "soc" ? "Folha confirmada do SOC" : "Planilha PNR"}
        <input ref={input} aria-label={kind === "soc" ? "Folha confirmada do SOC" : "Planilha PNR"} type="file" accept=".xlsx,.xls,.csv,.tsv" disabled={busy || mutation.isPending} onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} className="hidden" />
        <Button type="button" variant={kind === "pnr" ? "default" : "outline"} className="mt-2 block" disabled={busy || mutation.isPending} onClick={() => input.current?.click()}>{kind === "pnr" ? "Importar planilha PNR" : "Selecionar arquivo"}</Button>
      </label>
      {busy && <span className="text-sm text-muted-foreground">Lendo folha…</span>}
    </div>
    {file && <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 break-words text-sm"><b>{file.name}</b> · {file.lines.length} linhas{saved ? " · Importação salva" : " · Prévia, ainda não confirmada"}</div>
        {!saved && <Button disabled={mutation.isPending || pkgs.isFetching || Boolean(pkgs.error)} onClick={() => mutation.mutate()}>{mutation.isPending ? "Confirmando…" : kind === "soc" ? `Confirmar importação SOC (${eligible})` : "Confirmar importação PNR"}</Button>}
      </div>
      {pkgs.error && <p role="alert" className="text-destructive">Não foi possível consultar os pacotes. <Button variant="outline" onClick={() => pkgs.refetch()}>Tentar novamente</Button></p>}
      {savedRows.error && <p role="alert" className="text-destructive">Importação salva, mas o relatório não carregou. <Button variant="outline" onClick={() => savedRows.refetch()}>Tentar novamente</Button></p>}
      <div className="flex flex-wrap gap-2">
        <Button variant={group === "" ? "secondary" : "outline"} onClick={() => setGroup("")}>Todas ({file.lines.length})</Button>
        {Object.entries(counts).map(([key, n]) => <Button key={key} variant={group === key ? "secondary" : "outline"} onClick={() => setGroup(group === key ? "" : key)}>{IMPORT_LABELS[key] ?? key} ({n})</Button>)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{displayed.length} linhas neste grupo{displayed.length > 200 ? " · mostrando as primeiras 200" : ""}</span>
        <Button variant="outline" disabled={!rows.length} onClick={() => exportXlsx(`relatorio-${kind}.xlsx`, [{ name: "Todas as linhas", rows: rows.map((r) => ({ Linha: r.row, Código: r.code, "Journey Type": r.journey ?? "", Resultado: IMPORT_LABELS[r.result] ?? r.result, Detalhe: r.detail })) }])}>Baixar relatório completo</Button>
      </div>
      <div className="overflow-x-auto border">
        <table className="w-full min-w-[650px] text-sm"><thead className="bg-muted text-left"><tr><th className="p-3">Linha</th><th className="p-3">Tracking Number</th><th className="p-3">Journey Type</th><th className="p-3">Resultado</th><th className="p-3">Detalhe</th></tr></thead>
          <tbody>{displayed.slice(0, 200).map((r) => <tr key={r.row} className="border-t"><td className="p-3">{r.row}</td><td className="p-3 font-mono">{r.code || "—"}</td><td className="p-3">{r.journey ?? "—"}</td><td className="p-3">{IMPORT_LABELS[r.result] ?? r.result}</td><td className="p-3 text-muted-foreground">{r.detail}</td></tr>)}</tbody>
        </table>
      </div>
    </>}
  </section>;
}