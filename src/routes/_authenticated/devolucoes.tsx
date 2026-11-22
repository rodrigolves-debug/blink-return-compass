import { createFileRoute } from "@tanstack/react-router";
import { Shell, headMeta } from "@/components/app/Shell";
import { ModulePage } from "@/components/app/ModulePage";
import { RETURN_CATS } from "@/lib/returns";

export const Route = createFileRoute("/_authenticated/devolucoes")({
  head: () => headMeta("Devoluções — Blink Retornos", "Recebimento na base de devoluções, duplicados e avarias."),
  component: Page,
});

function Page() {
  const { user } = Route.useRouteContext();
  return (
    <Shell email={user.email ?? ""} title="Devoluções" subtitle="Pacotes que o entregador devolveu à base: insucessos, duplicados e avarias.">
      <ModulePage module="devolucoes" categories={RETURN_CATS} email={user.email ?? ""} />
    </Shell>
  );
}
