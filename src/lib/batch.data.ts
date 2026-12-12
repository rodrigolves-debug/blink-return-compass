import { supabase } from "@/integrations/supabase/client";
import { batchResult, type BatchHistory, type BatchPackage, type BatchScan } from "./batch";
import { packageEventEmail } from "./audit";
import { bahiaTime } from "./receiving";
import { stageLabel, type Carrier, type Stage } from "./returns";
import { fetchCafLinks } from "./caf.data";
import { PKG_COLS } from "./returns";

const CHUNK = 150;
const SCAN_COLS = "id,carrier,city,code,scanned_at,scanned_by_email,archived_at,archive_reason,in_trip";

/** Lê em blocos de códigos (nunca um pedido por código), paginando cada bloco. */
async function chunked<T>(codes: readonly string[], page: (slice: string[], from: number) => Promise<T[]>, size = CHUNK): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < codes.length; i += size) {
    const slice = codes.slice(i, i + size);
    for (let from = 0; ; from += 1000) {
      const rows = await page(slice, from);
      out.push(...rows);
      if (rows.length < 1000) break;
    }
  }
  return out;
}

/** Pesquisa somente leitura: pacotes e recebimentos (arquivados incluídos) e dados das CAFs, sob as permissões da equipe. */
export async function searchBatch(codes: readonly string[]) {
  const [packages, scans, links] = await Promise.all([
    chunked(codes, async (slice, from) => {
      const { data, error } = await supabase.from("packages").select(`${PKG_COLS},archived_at`).in("code", slice).order("id").range(from, from + 999);
      if (error) throw error;
      return data as unknown as BatchPackage[];
    }),
    chunked(codes, async (slice, from) => {
      const { data, error } = await supabase.from("receiving_scans").select(SCAN_COLS).in("code", slice).order("id").range(from, from + 999);
      if (error) throw error;
      return data as BatchScan[];
    }),
    fetchCafLinks(codes),
  ]);
  // Histórico de alterações dos pacotes achados, também em blocos (ids são mais longos que códigos).
  const events = await chunked(packages.map((p) => p.id), async (slice, from) => {
    const { data, error } = await supabase.from("package_events").select("id,package_id,action,created_at,actor_email,snapshot").in("package_id", slice).order("id").range(from, from + 999);
    if (error) throw error;
    return data;
  }, 60);
  const history = new Map<string, BatchHistory>();
  for (const ev of events) {
    const s = (ev.snapshot ?? {}) as { stage?: Stage; carrier?: Carrier; archived_at?: string | null; created_by_email?: string | null };
    const what = ev.action === "insert" ? "Bipado" : s.archived_at ? "Arquivado" : s.stage && s.carrier ? stageLabel(s.stage, s.carrier) : "Atualizado";
    history.set(ev.package_id, { count: (history.get(ev.package_id)?.count ?? 0) + 1, last: `${what} em ${bahiaTime(ev.created_at, true)} por ${packageEventEmail({ action: ev.action, actor_email: ev.actor_email, snapshot: s })}` });
  }
  return batchResult(codes, packages, scans, links, history);
}
