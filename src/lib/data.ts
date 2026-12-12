import type { Tables, TablesUpdate } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { PKG_COLS, type Carrier, type Category, type PackageRow } from "./returns";

export async function fetchPackages(f: { carrier?: Carrier; categories?: Category[] }): Promise<PackageRow[]> {
  const out: PackageRow[] = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase.from("packages").select(PKG_COLS).is("archived_at", null);
    if (f.carrier) q = q.eq("carrier", f.carrier);
    if (f.categories) q = q.in("category", f.categories);
    const { data, error } = await q.order("created_at", { ascending: false }).range(from, from + 999);
    if (error) throw error;
    out.push(...(data as unknown as PackageRow[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function fetchByCodes(codes: string[], includeArchived = false): Promise<PackageRow[]> {
  const uniq = [...new Set(codes.filter(Boolean))];
  const out: PackageRow[] = [];
  for (let i = 0; i < uniq.length; i += 200) {
    for (let from = 0; ; from += 1000) {
      let query = supabase.from("packages").select(PKG_COLS).in("code", uniq.slice(i, i + 200));
      if (!includeArchived) query = query.is("archived_at", null);
      const { data, error } = await query.order("id").range(from, from + 999);
      if (error) throw error;
      out.push(...(data as unknown as PackageRow[]));
      if (data.length < 1000) break;
    }
  }
  return out;
}

export async function fetchPnrItems(): Promise<Tables<"pnr_items">[]> {
  const out: Tables<"pnr_items">[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("pnr_items").select("*").is("archived_at", null).order("created_at", { ascending: false }).range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

/** Devolução final explícita da base à Total Express ou iMile; o banco só aceita pacotes na base e nunca sobrescreve. */
export async function returnToCarrier(carrier: Carrier, ids: string[], reference: string, notes: string) {
  const { data, error } = await supabase.rpc("return_to_carrier", { p_carrier: carrier, p_ids: ids, p_reference: reference, p_notes: notes });
  if (error) throw new Error(error.message);
  const r = data as { count?: number; skipped?: number } | null;
  return { count: r?.count ?? 0, skipped: r?.skipped ?? 0 };
}

export async function updateIds(ids: string[], patch: TablesUpdate<"packages">) {
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supabase.from("packages").update(patch).in("id", ids.slice(i, i + 200));
    if (error) throw error;
  }
}
