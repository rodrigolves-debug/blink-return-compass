import { createFileRoute } from "@tanstack/react-router";
import { Shell, headMeta } from "@/components/app/Shell";
import { ModulePage } from "@/components/app/ModulePage";
import { PUDO_CATS } from "@/lib/returns";

export const Route = createFileRoute("/_authenticated/pudo")({
  head: () => headMeta("PUDO — Blink Retornos", "Recebimento na base dos pacotes coletados em pontos de retirada."),
  component: Page,
});

function Page() {
  const { user } = Route.useRouteContext();
  return (
    <Shell email={user.email ?? ""} title="PUDO" subtitle="Pacotes coletados em pontos de retirada. Fluxo separado das devoluções.">
      <ModulePage module="pudo" categories={PUDO_CATS} email={user.email ?? ""} />
    </Shell>
  );
}
