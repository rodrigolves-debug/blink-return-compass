import { supabase } from "@/integrations/supabase/client";
import { batchResult, type BatchPackage, type BatchScan } from "./batch";
import { fetchCafLinks } from "./caf.data";
import { PKG_COLS } from "./returns";

const CHUNK = 150;
const SCAN_COLS = "id,carrier,city,code,scanned_at,scanned_by_email,archived_at,archive_reason";

/** Lê em blocos de códigos (nunca um pedido por código), paginando cada bloco. */
async function chunked<T>(codes: readonly string[], page: (slice: string[], from: number) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < codes.length; i += CHUNK) {
    const slice = codes.slice(i, i + CHUNK);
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
  return batchResult(codes, packages, scans, links);
}
