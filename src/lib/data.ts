import type { TablesUpdate } from "@/integrations/supabase/types";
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
    out.push(...(data as PackageRow[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function fetchByCodes(codes: string[]): Promise<PackageRow[]> {
  const uniq = [...new Set(codes.filter(Boolean))];
  const out: PackageRow[] = [];
  for (let i = 0; i < uniq.length; i += 200) {
    const { data, error } = await supabase.from("packages").select(PKG_COLS).is("archived_at", null).in("code", uniq.slice(i, i + 200));
    if (error) throw error;
    out.push(...(data as PackageRow[]));
  }
  return out;
}

export async function updateIds(ids: string[], patch: TablesUpdate<"packages">) {
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supabase.from("packages").update(patch).in("id", ids.slice(i, i + 200));
    if (error) throw error;
  }
}
