import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { readSheetBytes } from "./returns";

export const confirmImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    id: z.string().uuid(), kind: z.enum(["soc", "pnr"]),
    carrier: z.enum(["shopee", "imile", "total_express"]),
    filename: z.string().min(1).max(200).regex(/\.(xlsx|xls|csv|tsv)$/i),
    base64: z.string().min(1).max(13_400_000),
  }))
  .handler(async ({ data, context }) => {
    const binary = atob(data.base64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const parsed = readSheetBytes(bytes, data.filename, data.kind);
    if (parsed.error) throw new Error(parsed.error);
    // Parse the original again on the server: never trust client preview IDs/results.
    const { data: saved, error } = await context.supabase.rpc("confirm_sheet_import", {
      p_id: data.id, p_kind: data.kind, p_carrier: data.carrier, p_name: data.filename,
      p_file: data.base64, p_lines: JSON.parse(JSON.stringify(parsed.lines)),
    });
    if (error) throw new Error(error.message);
    const result = z.object({ id: z.string(), summary: z.record(z.number()), reused: z.boolean() }).parse(saved);
    return result;
  });