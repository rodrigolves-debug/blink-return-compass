import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { BATCH_LIMIT, NOT_FOUND, batchSheets, parseCodes, type BatchRow } from "@/lib/batch";
import { searchBatch } from "@/lib/batch.data";
import { bahiaDay } from "@/lib/receiving";
import { exportXlsx } from "@/lib/returns";

const SHOWN = 300;

/** Pesquisa em lote de AWBs/BRs no histórico: só leitura, com exportação da pesquisa corrente. */
export function BatchSearch() {
  const [text, setText] = useState("");
  const parsed = useMemo(() => parseCodes(text), [text]);
  const search = useMutation({ mutationFn: searchBatch, onError: () => toast.error("Não foi possível pesquisar. Tente de novo.") });
  const result = search.data;
  const columns = result?.found[0] ? (Object.keys(result.found[0]) as (keyof BatchRow)[]) : [];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (parsed.codes.length) search.mutate(parsed.codes);
  }
  function download() {
    if (result) exportXlsx(`pesquisa-awb-${bahiaDay(new Date())}.xlsx`, batchSheets(result));
  }

  return (
    <section className="rounded-md border bg-card p-4" aria-labelledby="batch-title">
      <h2 id="batch-title" className="font-bold">Pesquisa em lote de AWBs</h2>
      <p className="mt-1 text-sm text-muted-foreground">Cole vários códigos: um por linha ou separados por espaço, vírgula ou ponto e vírgula.</p>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <Textarea aria-label="Códigos AWB para pesquisar" value={text} onChange={(e) => setText(e.target.value)} rows={8} spellCheck={false} placeholder={"AMZC197311347TX\nINTT102227394TX\nBR262880476196E"} className="max-h-80 min-h-40 font-mono text-sm uppercase placeholder:normal-case" />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={!parsed.codes.length || search.isPending}>{search.isPending ? "Pesquisando…" : "Pesquisar todas"}</Button>
          <Button type="button" variant="outline" disabled={!text && !result} onClick={() => { setText(""); search.reset(); }}>Limpar</Button>
          <p className="min-w-0 text-sm text-muted-foreground" aria-live="polite">
            {parsed.typed === 0 ? "Nenhum código colado." : `${parsed.codes.length} ${parsed.codes.length === 1 ? "código" : "códigos"} para pesquisar`}
            {parsed.duplicates > 0 && ` · ${parsed.duplicates} ${parsed.duplicates === 1 ? "repetido ignorado" : "repetidos ignorados"}`}
          </p>
        </div>
        {parsed.over > 0 && <p role="alert" className="text-sm font-medium text-destructive">O limite é de {BATCH_LIMIT} códigos por pesquisa. Os últimos {parsed.over} não serão pesquisados.</p>}
      </form>

      {result && (
        <div className="mt-5 space-y-4">
          <div className="grid gap-3 sm:flex sm:items-end sm:justify-between">
            <dl className="grid grid-cols-3 gap-2 sm:w-full sm:max-w-md">
              {([["Pesquisadas", result.summary.searched, ""], ["Encontradas", result.summary.found, "text-success"], ["Não encontradas", result.summary.missing, result.summary.missing ? "text-destructive" : ""]] as const).map(([label, n, tone]) => (
                <div key={label} className="min-w-0 rounded-md border bg-background px-3 py-2">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className={`text-xl font-bold tabular-nums ${tone}`}>{n}</dd>
                </div>
              ))}
            </dl>
            <Button type="button" variant="outline" className="sm:shrink-0" onClick={download}>Exportar XLSX</Button>
          </div>

          <div>
            <h3 className="text-sm font-semibold">Encontrados <span className="font-normal text-muted-foreground">· {result.summary.records} {result.summary.records === 1 ? "registro" : "registros"}</span></h3>
            {result.found.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Nenhum código encontrado no histórico.</p> : (
              <>
                <div className="mt-2 max-h-[28rem] overflow-auto rounded-md border" tabIndex={0} role="region" aria-label="Registros encontrados">
                  <table className="w-max min-w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-muted">
                      <tr>{columns.map((c) => <th key={c} scope="col" className="whitespace-nowrap border-b px-2 py-1.5 font-semibold">{c}</th>)}</tr>
                    </thead>
                    <tbody>
                      {result.found.slice(0, SHOWN).map((r, i) => (
                        <tr key={i} className="border-b last:border-b-0 odd:bg-background">
                          {columns.map((c) => <td key={c} className={`max-w-72 truncate whitespace-nowrap px-2 py-1.5 ${c === "Código" ? "font-mono font-semibold" : ""}`} title={r[c]}>{r[c]}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {result.found.length > SHOWN && <p className="mt-2 text-xs text-muted-foreground">Mostrando {SHOWN} de {result.found.length} registros. Exporte o XLSX para ver todos.</p>}
              </>
            )}
          </div>

          {result.missing.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">Não encontrados <span className="font-normal text-muted-foreground">· {result.missing.length}</span></h3>
              <ul className="mt-2 grid max-h-64 gap-1.5 overflow-auto rounded-md border p-2 sm:grid-cols-2 lg:grid-cols-3" aria-label="Códigos não encontrados">
                {result.missing.slice(0, SHOWN).map((code) => (
                  <li key={code} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-sm bg-background px-2 py-1 text-xs">
                    <span className="truncate font-mono font-semibold">{code}</span>
                    <span className="shrink-0 rounded-sm bg-destructive/10 px-1.5 py-0.5 font-medium text-destructive">{NOT_FOUND}</span>
                  </li>
                ))}
              </ul>
              {result.missing.length > SHOWN && <p className="mt-2 text-xs text-muted-foreground">Mostrando {SHOWN} de {result.missing.length}. Exporte o XLSX para ver todos.</p>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
