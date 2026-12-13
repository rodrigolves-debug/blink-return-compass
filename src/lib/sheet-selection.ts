import { parseCodes } from "./batch";
import type { Carrier, PackageRow } from "./returns";

type Selectable = Pick<PackageRow, "id" | "code" | "carrier" | "stage">;

/** Read-only matching: only active packages supplied by the page, of the chosen carrier and in the base. */
export function matchSheetCodes(text: string, rows: Selectable[], carrier: Carrier) {
  const parsed = parseCodes(text);
  const available = new Map(rows.filter((r) => r.carrier === carrier && r.stage === "na_base").map((r) => [r.code, r.id]));
  return { ...parsed, ids: parsed.codes.flatMap((code) => { const id = available.get(code); return id ? [id] : []; }), unavailable: parsed.codes.filter((code) => !available.has(code)) };
}

/** An empty explicit selection must never silently export every package. */
export function sheetSelection<T extends Selectable>(rows: T[], ids: Set<string>, explicit: boolean): T[] {
  return rows.filter((r) => r.stage === "na_base" && (!explicit || ids.has(r.id)));
}