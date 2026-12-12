import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn(), select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: mocks }));
import { ensureTeamAccess } from "./team.data";

describe("acesso à equipe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of ["from", "select", "eq"] as const) mocks[key].mockReturnValue(mocks);
  });
  it("preserva o acesso de quem já é membro sem pedir o código novamente", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { user_id: "member" }, error: null });
    expect(await ensureTeamAccess("member")).toBe(true);
    expect(mocks.eq).toHaveBeenCalledWith("user_id", "member");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("libera novo membro somente quando o banco aceita o código", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    expect(await ensureTeamAccess("new")).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith("join_team");
  });
  it("não libera conta com código incorreto ou ausente", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    expect(await ensureTeamAccess("new")).toBe(false);
  });
  it("não libera acesso se a consulta de membros falhar", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: new Error("rede") });
    await expect(ensureTeamAccess("new")).rejects.toThrow("rede");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("não libera acesso se a validação do código falhar", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.rpc.mockResolvedValue({ data: null, error: new Error("rede") });
    await expect(ensureTeamAccess("new")).rejects.toThrow("rede");
  });
});