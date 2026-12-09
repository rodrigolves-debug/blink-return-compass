import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Carrier } from "./returns";
import type { LabelCode, LabelColor } from "./labels";

export const LABELS_KEY = ["labels"] as const;

/** Pastas, etiquetas e códigos ativos (arquivados ficam só no banco, como histórico). */
export const labelsQuery = queryOptions({ queryKey: [...LABELS_KEY, "all"], staleTime: 30000, queryFn: async () => {
  const [folders, labels] = await Promise.all([
    supabase.from("label_folders").select("id,name").is("archived_at", null).order("name"),
    supabase.from("labels").select("id,folder_id,name,color").is("archived_at", null).order("name"),
  ]);
  if (folders.error) throw folders.error;
  if (labels.error) throw labels.error;
  const active = new Set(folders.data.map((f) => f.id));
  const live = labels.data.filter((l) => active.has(l.folder_id));
  const ids = new Set(live.map((l) => l.id));
  const codes: LabelCode[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("label_codes").select("id,label_id,carrier,code,created_at,created_by_email").is("archived_at", null).order("created_at", { ascending: false }).order("id").range(from, from + 999);
    if (error) throw error;
    codes.push(...data.filter((c) => ids.has(c.label_id)));
    if (data.length < 1000) break;
  }
  return { folders: folders.data, labels: live, codes };
} });

export async function createFolder(name: string) {
  const { error } = await supabase.from("label_folders").insert({ name: name.trim() });
  if (error) throw error;
}
export async function createLabel(folder_id: string, name: string, color: LabelColor) {
  const { data, error } = await supabase.from("labels").insert({ folder_id, name: name.trim(), color }).select("id").single();
  if (error) throw error;
  return data.id;
}
export async function addLabelCode(label_id: string, carrier: Carrier, code: string) {
  const { error } = await supabase.from("label_codes").insert({ label_id, carrier, code });
  if (error) throw error;
}
/** Nunca apaga: marca como arquivado para manter o histórico. */
export async function archiveLabelItem(table: "label_folders" | "labels" | "label_codes", id: string) {
  const { error } = await supabase.from(table).update({ archived_at: new Date().toISOString() }).eq("id", id).is("archived_at", null);
  if (error) throw error;
}
