import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SIGNALS, type ScanSignal } from "@/lib/scan-signal";
import type { SoundStatus } from "@/hooks/use-receiving-sound";

export type SignalNotice = { signal: ScanSignal; message: string; at: number };
const TONE: Record<ScanSignal, { box: string; lamp: string }> = {
  ok: { box: "border-success bg-success/10", lamp: "bg-success text-success" },
  outside: { box: "border-outside bg-outside/15", lamp: "bg-outside text-outside" },
  duplicate: { box: "border-warning bg-warning/15", lamp: "bg-warning text-warning" },
  error: { box: "border-destructive bg-destructive/10", lamp: "bg-destructive text-destructive" },
};

/** Luz de sinalização da última bipagem: verde recebido, roxo fora da viagem, amarelo duplicado, vermelho erro. */
export function SignalLight({ notice, saving = false }: { notice: SignalNotice | null; saving?: boolean }) {
  if (saving) return <p role="status" className="flex min-h-12 items-center gap-3 rounded-md border px-3 py-2 text-sm text-muted-foreground"><span className="size-4 shrink-0 animate-pulse rounded-full bg-muted-foreground" />Salvando… aguardando confirmação.</p>;
  if (!notice) return <p className="flex min-h-12 items-center gap-3 rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground"><span className="size-4 shrink-0 rounded-full bg-muted" />Aguardando bipagem.</p>;
  const tone = TONE[notice.signal];
  return (
    <div key={notice.at} role={notice.signal === "ok" ? "status" : "alert"} data-signal={notice.signal} className={`animate-signal grid min-h-12 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-md border-2 px-3 py-2 ${tone.box}`}>
      <span aria-hidden className={`size-5 shrink-0 rounded-full shadow-[0_0_14px_3px_currentColor] ${tone.lamp}`} />
      <p className="min-w-0 break-words text-sm text-foreground"><b className="mr-2 uppercase tracking-wide">{SIGNALS[notice.signal].label}</b>{notice.message}</p>
    </div>
  );
}

/** Informa o estado real do áudio: nunca diz que está ligado enquanto o navegador ainda bloqueia o som. */
export function SoundToggle({ sound }: { sound: { status: SoundStatus; enabled: boolean; toggle: () => void } }) {
  const blocked = sound.status === "blocked";
  const label = sound.status === "on" ? "Som ligado" : sound.status === "off" ? "Som desligado" : sound.status === "unsupported" ? "Som indisponível neste navegador" : "Som bloqueado · toque para ativar";
  return (
    <Button type="button" variant={blocked ? "outline" : "ghost"} disabled={sound.status === "unsupported"} onClick={sound.toggle} aria-pressed={sound.status === "on"} className={blocked ? "border-warning bg-warning/15 text-foreground" : ""}>
      {sound.status === "on" ? <Volume2 /> : <VolumeX />}{label}
    </Button>
  );
}

export function OutsideBadge() {
  return <span className="inline-block rounded-sm bg-outside px-1.5 py-0.5 font-sans text-[11px] font-semibold uppercase tracking-wide text-outside-foreground">Fora da viagem</span>;
}
