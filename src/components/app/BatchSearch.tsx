import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { BATCH_LIMIT, NOT_FOUND, NOT_INFORMED, batchSheets, parseCodes, type BatchRow } from "@/lib/batch";
import { OUTSIDE } from "@/lib/scan-signal";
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
  const [open, setOpen] = useState<number | null>(null);
  const detail = open === null ? undefined : result?.found[open];
  const columns = result?.found[0] ? (Object.keys(result.found[0]) as (keyof BatchRow)[]) : [];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (parsed.codes.length) { setOpen(null); search.mutate(parsed.codes); }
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
          <Button type="button" variant="outline" disabled={!text && !result} onClick={() => { setText(""); setOpen(null); search.reset(); }}>Limpar</Button>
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
            <dl className="grid grid-cols-2 gap-2 sm:w-full sm:max-w-xl sm:grid-cols-4">
              {([["Pesquisadas", result.summary.searched, ""], ["Encontradas", result.summary.found, "text-success"], ["Não encontradas", result.summary.missing, result.summary.missing ? "text-destructive" : ""], ["Fora da viagem", result.summary.outside, result.summary.outside ? "text-outside" : ""]] as const).map(([label, n, tone]) => (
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
                        <tr key={i} className={`border-b align-top last:border-b-0 ${r.Sinalização === OUTSIDE ? "bg-outside/10" : open === i ? "bg-accent/15" : "odd:bg-background"}`}>
                          {columns.map((c) => <td key={c} className={`px-2 py-1.5 ${c === "Endereço completo" ? "min-w-72 max-w-md whitespace-normal break-words" : "max-w-72 truncate whitespace-nowrap"} ${r[c] === NOT_INFORMED ? "text-muted-foreground" : ""} ${c === "Sinalização" && r[c] === OUTSIDE ? "font-semibold text-outside" : ""}`} title={r[c]}>
                            {c === "Código" ? <button type="button" className="font-mono font-semibold underline decoration-dotted underline-offset-2" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>{r[c]}</button> : r[c]}
                          </td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Toque em um código para ver todos os dados do registro sem cortes.{result.found.length > SHOWN ? ` Mostrando ${SHOWN} de ${result.found.length} registros; exporte o XLSX para ver todos.` : ""}</p>
                {detail && (
                  <div className="mt-3 rounded-md border bg-background p-3" aria-live="polite">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                      <h4 className="min-w-0 truncate font-mono text-sm font-bold">{detail.Código} <span className="font-sans font-normal text-muted-foreground">· {detail.Origem}</span></h4>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(null)}>Fechar</Button>
                    </div>
                    <dl className="mt-2 grid gap-x-4 gap-y-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                      {columns.filter((c) => c !== "Código" && c !== "Origem").map((c) => (
                        <div key={c} className={`min-w-0 ${c === "Endereço completo" ? "sm:col-span-2" : ""}`}>
                          <dt className="text-muted-foreground">{c}</dt>
                          <dd className={`break-words font-medium ${detail[c] === NOT_INFORMED ? "font-normal text-muted-foreground" : ""} ${detail[c] === OUTSIDE ? "text-outside" : ""}`}>{detail[c]}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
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
