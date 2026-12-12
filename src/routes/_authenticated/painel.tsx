import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Shell, Stat, headMeta } from "@/components/app/Shell";
import { PUDO_CATS, RETURN_CATS, type Category, type Stage } from "@/lib/returns";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => headMeta("Visão geral — Blink Retornos", "Resumo da base: devoluções, PUDO e envios ao SOC."),
  component: Page,
});

/** Saída definitiva da base: SOC (Shopee) ou devolução à Total Express/iMile. */
const OUT: Stage[] = ["enviado_soc", "devolvido_transportadora"];

async function count(cats: Category[], stages: Stage[], sentToday = false) {
  let q = supabase.from("packages").select("id", { count: "exact", head: true }).is("archived_at", null).in("category", cats).in("stage", stages);
  if (sentToday) { const d = new Date(); d.setHours(0, 0, 0, 0); q = q.gte("sent_at", d.toISOString()); }
  const { count: n } = await q;
  return n ?? 0;
}

function Page() {
  const { user } = Route.useRouteContext();
  const c = useQuery({
    queryKey: ["overview"],
    queryFn: async () => {
      const [rb, rs, rl, pb, ps, pl] = await Promise.all([
        count(RETURN_CATS, ["na_base"]), count(RETURN_CATS, OUT, true), count(RETURN_CATS, ["conferencia_legado"]),
        count(PUDO_CATS, ["na_base"]), count(PUDO_CATS, OUT, true), count(PUDO_CATS, ["conferencia_legado"]),
      ]);
      return { rb, rs, rl, pb, ps, pl };
    },
  });
  const d = c.data;
  return (
    <Shell email={user.email ?? ""} title="Visão geral" subtitle="Cada módulo tem seus próprios números. Nada é somado entre eles.">
      <Module title="Devoluções" to="/devolucoes" stats={[["Na base", d?.rb], ["Devolvidos à transportadora hoje", d?.rs], ["Em conferência", d?.rl]]} />
      <Module title="PUDO" to="/pudo" stats={[["Na base", d?.pb], ["Devolvidos à transportadora hoje", d?.ps], ["Em conferência", d?.pl]]} />
    </Shell>
  );
}

function Module({ title, to, stats }: { title: string; to: "/devolucoes" | "/pudo"; stats: [string, number | undefined][] }) {
  return (
    <section className="rounded-md border bg-card p-4 sm:p-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">{title}</h2>
        <Link to={to} className="text-sm font-semibold underline underline-offset-4">Abrir</Link>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stats.map(([l, v], i) => <Stat key={l} label={l} value={v ?? "–"} tone={i === 0 ? "dark" : undefined} />)}
      </div>
    </section>
  );
}
