<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Package changes are logged by a DB trigger into package_events and rows are archived (archived_at), never deleted — so no data is lost.
- Return-sheet business rules live in src/lib/returns.ts with tests in src/lib/returns.test.ts.
- Package lifecycle lives in packages.stage (na_base / enviado_soc / conferencia_legado); legacy status/returned_at/batch_id columns are kept read-only for history — never infer SOC shipment from them.
- Each module (Devoluções, PUDO, Envio, Conferência, Histórico, Relatórios) is its own route under src/routes/_authenticated sharing src/components/app/Shell.tsx; the PNR module was removed from the UI but pnr_items/pnr_events data stay read-only for history.
- Sheet generation is a pure download; SOC confirmation uses an authenticated server reparse and an atomic database RPC with immutable import/row evidence, because preview IDs and partial browser writes are not trustworthy.
- Store original sheet bytes with protected import records and fingerprint per kind/carrier; repeat confirmation returns the existing import to prevent duplicate history and stage changes.
- PNR outcomes are derived from stage plus confirmed import evidence, including archived packages; no reconciliation physically removes PNR source rows.
- Import history invalidation uses data-free private per-user broadcasts after the import transaction; original file bytes must never enter realtime payloads.
- SOC correction is guarded by the database predicate tested against a minted team session: only unproven sent-to-base transitions with cleared shipping metadata and unchanged identity are allowed; imported proof is immutable.
- Keep query data fresh for 30 seconds and coalesce row-change bursts before invalidation to avoid duplicate reads; mutations and confirmed-import broadcasts still invalidate immediately.
- Use the same tracking-header matcher for header discovery and column selection, including SPX Tracking Number, so browser previews and authenticated reparsing agree.
- Keep grouped global navigation in Shell, shared by the collapsible desktop sidebar and Radix mobile Sheet, so all modules retain identical navigation and accessible mobile focus handling.
- Reports use a dedicated read-only paginated active-package query and pure analytics/export functions, so volume definitions are testable without database writes; URL search holds report and detail filters, and current stock is independent of the flow period.
- Receiving uses an immutable team-scoped receiving_scans table, dedicated query keys and pure Bahia-time analytics; never write packages or invalidate return queries for receiving events, to keep the operational flows independent. User UUIDs have no foreign key to managed auth tables. Only the persistence result emits scanner audio, not realtime, to prevent duplicate sounds.
- Administrative reset archives operational rows without changing scan payloads or SOC evidence; receiving queries exclude archived rows, history reads them, and uniqueness applies only to active scans/packages so archived test codes can be reused.
- Total CAF receiving uses reviewed immutable trip manifests and original documents; a team-only atomic RPC validates AWB membership, city, duplicates and trip state before inserting receiving_scans and match evidence, never packages. Photo/PDF extraction runs through authenticated gateway functions and requires human review plus complete CAF pages before confirmation; private data-free trip broadcasts keep document bytes out of realtime payloads.
- Total AWB data (CAF, recipient, address, weight, description, city) is looked up from confirmed CAF trip manifests via the team-only caf_awb_details RPC plus active receiving_scans for the real receipt time; packages never copy it, and missing links are shown as "Sem dados CAF" rather than guessed.
- Receiving and CAF exports emit one worksheet per city (never a mixed package sheet); Total rows get CAF columns through an injected column function so receiving.ts stays independent of caf.ts.
- Keep `.env` tracked in git (never add it to .gitignore): it holds only the public backend URL and publishable key, and the published build has no backend config without it.

- Labels use independent team-scoped folders, labels and normalized carrier/code assignments, with archive-only removal and immutable assignment identity, so organization never changes package or receiving lifecycle.
- Team membership is granted only by the join_team RPC, which checks a hashed team code kept in a table no client role can read; the sign-up form passes the typed code in account metadata and the _authenticated layout joins or redirects to /equipe before child loaders run. Never put the code value in the repo or client code.
- Package event actor_email is stamped from the authenticated JWT in the audit trigger; historical updates without that evidence show an explicit missing-email label rather than borrowing a creator or sender's email.
- Histórico batch search is read-only: logic in src/lib/batch.ts, chunked reads in batch.data.ts, never one request per code.
