import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// Run with a minted team session; never store credentials in the repository.
const token = process.env['SOC_CORRECTION_TEST_TOKEN'];
const url = import.meta.env['VITE_SUPABASE_URL'];
const key = import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
const suite = token ? describe : describe.skip;

suite("proteção real do banco para correção sem comprovante", () => {
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const oldRow = {
    id: "test", code: "BRTEST", notes: "Teste: FOLHA_DE_DEVOLUÇÃO_2",
    stage: "enviado_soc", confirmed_import_id: null,
    sent_at: "2026-11-22T16:12:00Z", sent_by_email: "team", shipment_id: "old-sheet",
  };
  const newRow = { ...oldRow, stage: "na_base", sent_at: null, sent_by_email: null, shipment_id: null };
  async function allowed(old: Record<string, unknown>, next: Record<string, unknown>) {
    const { data, error } = await client.rpc("can_correct_unconfirmed_soc", {
      old_row: JSON.parse(JSON.stringify(old)), new_row: JSON.parse(JSON.stringify(next)),
    });
    expect(error).toBeNull();
    return data;
  }
  it("permite apenas retorno sem comprovante com dados de envio limpos", async () => {
    expect(await allowed(oldRow, newRow)).toBe(true);
  });
  it("não permite reverter comprovante existente mesmo tentando removê-lo", async () => {
    expect(await allowed({ ...oldRow, confirmed_import_id: "proof" }, newRow)).toBe(false);
  });
  it("não permite introduzir comprovante no retorno", async () => {
    expect(await allowed(oldRow, { ...newRow, confirmed_import_id: "proof" })).toBe(false);
  });
  it("não permite manter data, responsável ou folha durante a correção", async () => {
    for (const field of ['sent_at', 'sent_by_email', 'shipment_id'] as const) {
      expect(await allowed(oldRow, { ...newRow, [field]: oldRow[field] })).toBe(false);
    }
  });
  it("não permite alterar código ou observação durante a correção", async () => {
    expect(await allowed(oldRow, { ...newRow, code: "BROTHER" })).toBe(false);
    expect(await allowed(oldRow, { ...newRow, notes: "changed" })).toBe(false);
  });
  it("não permite reclassificar legado como base", async () => {
    expect(await allowed({ ...oldRow, stage: "conferencia_legado" }, newRow)).toBe(false);
  });
  it("o trigger real rejeita reversão do pacote de teste arquivado com prova", async () => {
    const { data: pkg, error: readError } = await client.from("packages").select("id,stage,confirmed_import_id")
      .eq("code", "BRTESTSOC261122A").not("confirmed_import_id", "is", null).single();
    expect(readError).toBeNull();
    if (!pkg) throw new Error("Pacote confirmado de teste não encontrado");
    const { error } = await client.from("packages").update({ stage: "na_base", confirmed_import_id: null, sent_at: null, sent_by_email: null, shipment_id: null }).eq("id", pkg.id);
    expect(error?.message).toContain("Confirmação preservada");
    const { data: after } = await client.from("packages").select("stage,confirmed_import_id").eq("id", pkg.id).single();
    expect(after).toEqual({ stage: "enviado_soc", confirmed_import_id: pkg.confirmed_import_id });
  });
});