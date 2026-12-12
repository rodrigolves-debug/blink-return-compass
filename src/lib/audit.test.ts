import { describe, expect, it } from "vitest";
import { packageEventEmail } from "./audit";

describe("e-mail de quem fez a alteração", () => {
  it("mostra o autor da alteração, não quem criou o pacote", () => {
    expect(packageEventEmail({ action: "update", actor_email: "editor@example.test", snapshot: { created_by_email: "scanner@example.test" } })).toBe("editor@example.test");
  });
  it("mantém o e-mail da bipagem antiga quando registrado", () => {
    expect(packageEventEmail({ action: "insert", actor_email: null, snapshot: { created_by_email: "scanner@example.test" } })).toBe("scanner@example.test");
  });
  it("não inventa autor de atualização antiga sem e-mail registrado", () => {
    expect(packageEventEmail({ action: "update", actor_email: null, snapshot: { created_by_email: "scanner@example.test" } })).toBe("E-mail não registrado");
  });
});