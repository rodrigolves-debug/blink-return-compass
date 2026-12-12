/** Sinais de bipagem: cada evento tem cor, rótulo e som próprios, para nunca confundir fora da viagem com duplicado ou erro. */
export type ScanSignal = "ok" | "outside" | "duplicate" | "error";
export type Tone = { freq: number; at: number; dur: number };
export const SIGNALS: Record<ScanSignal, { label: string; wave: OscillatorType; tones: Tone[] }> = {
  // Dois toques agudos subindo.
  ok: { label: "Recebido", wave: "square", tones: [{ freq: 1175, at: 0, dur: 0.09 }, { freq: 1568, at: 0.1, dur: 0.16 }] },
  // Sirene alternada, mais longa: inconfundível com os demais.
  outside: { label: "Fora da viagem", wave: "triangle", tones: [{ freq: 784, at: 0, dur: 0.14 }, { freq: 523, at: 0.15, dur: 0.14 }, { freq: 784, at: 0.3, dur: 0.14 }, { freq: 523, at: 0.45, dur: 0.14 }] },
  // Três toques médios, curtos e iguais.
  duplicate: { label: "Duplicado", wave: "square", tones: [{ freq: 440, at: 0, dur: 0.08 }, { freq: 440, at: 0.14, dur: 0.08 }, { freq: 440, at: 0.28, dur: 0.08 }] },
  // Um zumbido grave e contínuo.
  error: { label: "Erro", wave: "sawtooth", tones: [{ freq: 150, at: 0, dur: 0.55 }] },
};
export type CafStatus = "success" | "invalid" | "outside" | "duplicate" | "city" | "closed";
/** Fora da viagem é registrado e tem sinal próprio; cidade errada, viagem fechada e código inválido são erro. */
export function cafSignal(status: CafStatus): ScanSignal {
  return status === "success" ? "ok" : status === "outside" ? "outside" : status === "duplicate" ? "duplicate" : "error";
}
/** "Está na viagem?" das planilhas: nulo significa transportadora sem romaneio carregado, nunca um SIM presumido. */
export const NO_MANIFEST = "Sem romaneio";
export const OUTSIDE = "FORA DA VIAGEM";
export const tripAnswer = (inTrip: boolean | null | undefined) => (inTrip === true ? "SIM" : inTrip === false ? "NÃO" : NO_MANIFEST);
export const tripColumns = (inTrip: boolean | null | undefined) => ({ "Está na viagem?": tripAnswer(inTrip), Sinalização: inTrip === false ? OUTSIDE : "" });
