import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { ReportPackage } from "./reports";

export const REPORT_COLUMNS = "id,code,carrier,category,stage,district,weight_kg,created_at,received_at,sent_at,confirmed_import_id,archived_at";

/** Stable unique ordering and explicit ranges avoid the Data API's 1,000-row ceiling. */
export async function fetchReportPackages(signal?: AbortSignal): Promise<ReportPackage[]> {
  const rows = new Map<string, ReportPackage>();
  for (let from = 0; ; from += 1000) {
    let query = supabase.from("packages").select(REPORT_COLUMNS).is("archived_at", null).order("id").range(from, from + 999);
    if (signal) query = query.abortSignal(signal);
    const { data, error } = await query;
    if (error) throw error;
    for (const p of data) rows.set(p.id, p);
    if (data.length < 1000) break;
  }
  return [...rows.values()];
}

export const reportsQueryOptions = () => queryOptions({
  queryKey: ["reports", "active-packages"],
  queryFn: ({ signal }) => fetchReportPackages(signal),
  staleTime: 30_000,
});