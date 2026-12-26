import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * 📄 عمود «شهايد»: الرد السريع الأول، وبعده السيرفر بيقول («more») أنهي عربيات لسه يتدوّر عليها **جوّه** الشهايد
 * ⇒ بتتسأل في الخلفية على دفعات صغيرة وخاناتها بتتملى لوحدها. المندوب العادي مابيجيلوش «more» ⇒ زي الأول.
 */
vi.mock("@/lib/authHeader", () => ({ authHeader: async () => ({}) }));
import { requestCertificates, getCertState, clearCertStates, CERT_DEEP_CHUNK } from "@/lib/certificateBatch";

type Body = { plates: string[]; deep?: boolean };
const bodies: Body[] = [];
let reply: (b: Body) => unknown;
beforeEach(() => {
  clearCertStates(); bodies.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: string }) => {
    const b = JSON.parse(init.body) as Body; bodies.push(b);
    const r = reply(b);
    return r ? { ok: true, status: 200, headers: new Headers(), json: async () => r } : { ok: false, status: 502, headers: new Headers(), json: async () => ({}) };
  }));
});
afterEach(() => vi.unstubAllGlobals());
const until = (f: () => boolean) => vi.waitFor(() => { if (!f()) throw new Error("لسه"); });
const plates = (n: number) => Array.from({ length: n }, (_, i) => `سرح${1000 + i}`);

describe("عمود «شهايد» — التدوير جوّه الشهايد في الخلفية", () => {
  it("🔴 اللي مالهاش نتيجة بتفضل «بيدوّر…» لحد الرد التاني وبعدين «شهادة»", async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    reply = (b) => (b.deep ? { results: { "سرح5771": [{ id: "N", name: "REPO-1-2.pdf" }, { id: "O", name: "REPO-1-1.pdf" }] }, failed: [] } : { results: { "سرح5771": [] }, failed: [], more: ["سرح5771"] });
    const real = fetch as unknown as (u: string, i: { body: string }) => Promise<unknown>;
    vi.stubGlobal("fetch", async (u: string, i: { body: string }) => { if (JSON.parse(i.body).deep) await gate; return real(u, i); });
    requestCertificates(["س ر ح 5771"]);
    await until(() => bodies.length === 1);
    await new Promise((r) => setTimeout(r, 20));
    expect(getCertState("سرح5771")).toEqual({ s: "loading" });
    release();
    await until(() => getCertState("سرح5771")?.s === "found");
    expect(getCertState("سرح5771")).toMatchObject({ s: "found", cert: { id: "N" }, count: 2 });
  });
  it("اللي ليها شهادة بتفضل ظاهرة وهي بتدوّر على أحدث", async () => {
    reply = (b) => (b.deep ? null : { results: { "سرح5771": [{ id: "O", name: "س ر ح 5771.pdf" }] }, failed: [], more: ["سرح5771"] });
    requestCertificates(["سرح5771"]);
    await until(() => bodies.length === 2);
    await new Promise((r) => setTimeout(r, 20));
    // الرد التاني فشل ⇒ اللي معانا أحسن من «تعذّر»
    expect(getCertState("سرح5771")).toMatchObject({ s: "found", cert: { id: "O" } });
  });
  it("🔴 الرد التاني فشل ومفيش نتيجة ⇒ «تعذّر» مش «مفيش»", async () => {
    reply = (b) => (b.deep ? null : { results: { "سرح5771": [] }, failed: [], more: ["سرح5771"] });
    requestCertificates(["سرح5771"]);
    await until(() => getCertState("سرح5771")?.s === "error");
  });
  it("على دفعات صغيرة ورا بعض", async () => {
    const all = plates(CERT_DEEP_CHUNK * 2 + 3);
    reply = (b) => ({ results: Object.fromEntries(b.plates.map((p) => [p, []])), failed: [], ...(b.deep ? {} : { more: b.plates }) });
    requestCertificates(all);
    await until(() => all.every((p) => getCertState(p)?.s === "none"));
    expect(bodies.filter((b) => b.deep).map((b) => b.plates.length)).toEqual([CERT_DEEP_CHUNK, CERT_DEEP_CHUNK, 3]);
  });
  it("🛑 من غير «more» (المندوب العادي) ⇒ طلب واحد زي الأول", async () => {
    reply = () => ({ results: { "سرح5771": [] }, failed: [] });
    requestCertificates(["سرح5771"]);
    await until(() => getCertState("سرح5771")?.s === "none");
    await new Promise((r) => setTimeout(r, 20));
    expect(bodies).toHaveLength(1);
  });
});
