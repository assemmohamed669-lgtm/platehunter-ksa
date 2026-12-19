/**
 * 📤 كارت «مشاركة التشييك» تحت صفحة التشييك (المالك ١٩ ديسمبر ٢٠٢٦) — `components/AppCheckReportCard.tsx`.
 * «اللي ظاهر عندة يبقي قدامه علامه صح واللي مش ظاهر علامه خطأ» · «زر سهمين كدة يقدر يظهر القايمه او يخفيها علشان لما
 * يختار كذا مندوب والقديمه تكبر هتبقي ماليه للشاشه».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  state: { enabled: true, publisher: true, reporter: true, recipient: false, recipients: 2, mode: "app", files: 1, syncing: false, lastPublish: null } as Record<string, unknown>,
  save: vi.fn(async (ids: string[]) => ({ ok: true as const, count: ids.length })),
  people: [
    { id: "u-1", username: "أحمد", team: "مجموعه عاصم" },
    { id: "u-2", username: "سامي", team: null },
    { id: "u-3", username: "طه", team: "مجموعه عفيفي شغل" },
  ],
}));

vi.mock("@/lib/appCheck", () => ({
  getAppCheckState: () => h.state,
  subscribeAppCheck: () => () => {},
  fetchAppCheckReport: vi.fn(async () => ({
    set: { version: "v1", updatedAt: "2026-12-19T10:00:00Z", recipients: ["u-1", "u-2"], files: [{ slot: "check", path: "v1/check", fileName: "تشييك.xlsx", plates: 120 }] },
    rows: [
      { row: { agent_id: "u-1", username: "أحمد", mode: "app", version: "v1", files: 1, updated_at: null, last_seen: null }, ok: true, reason: "" },
      { row: { agent_id: "u-2", username: "سامي", mode: "own", version: null, files: 1, updated_at: null, last_seen: null }, ok: false, reason: "عنده ملف تشييك رفعه بنفسه" },
    ],
  })),
  fetchCheckSharePeople: vi.fn(async () => h.people),
  setCheckShareRecipients: h.save,
}));

import AppCheckReportCard from "@/components/AppCheckReportCard";

beforeEach(() => {
  localStorage.clear();
  h.save.mockClear();
  h.state = { ...h.state, publisher: true, reporter: true };
});
afterEach(() => cleanup());

describe("✓/✗ + زرار السهمين", () => {
  it("✓ قدام اللي نزل عنده و✗ بالسبب قدام اللي لأ", async () => {
    render(<AppCheckReportCard />);
    expect(await screen.findByText("✓ 1")).toBeTruthy();
    expect(screen.getByText("✗ 1")).toBeTruthy();
    expect(screen.getByLabelText("نزل عنده")).toBeTruthy();
    expect(screen.getByLabelText("مش عنده")).toBeTruthy();
    expect(screen.getByText(/رفعه بنفسه/)).toBeTruthy();
  });

  it("السهمين بيخفوا القايمة ويظهروها — والاختيار بيتفتكر", async () => {
    render(<AppCheckReportCard />);
    const btn = await screen.findByRole("button", { name: /اخفي القايمة/ });
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(btn);
    expect(screen.queryByText("أحمد")).toBeNull();
    expect(screen.getByRole("button", { name: /اظهر القايمة/ }).getAttribute("aria-expanded")).toBe("false");
    expect(localStorage.getItem("ph:checkShare:listOpen")).toBe("0");
    cleanup();
    render(<AppCheckReportCard />);
    expect(await screen.findByRole("button", { name: /اظهر القايمة/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /اظهر القايمة/ }));
    expect(screen.getByText("أحمد")).toBeTruthy();
  });
});

describe("👥 اختيار الناس (عفيفي بس)", () => {
  it("بيفتح كل المشتركين واللي مختارين قبل كده متعلّم عليهم — بحث + تحديد الكل + حفظ", async () => {
    render(<AppCheckReportCard />);
    fireEvent.click(await screen.findByRole("button", { name: /اختار مين يوصله التشييك/ }));
    await screen.findByText("طه");
    const box = (name: string) => screen.getByText(name, { selector: "label span" }).closest("label")!.querySelector("input") as HTMLInputElement;
    expect(box("أحمد").checked).toBe(true);
    expect(box("سامي").checked).toBe(true);
    expect(box("طه").checked).toBe(false);
    fireEvent.change(screen.getByPlaceholderText(/دوّر/), { target: { value: "طه" } });
    expect(screen.queryByText("سامي", { selector: "label span" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "تحديد الكل" }));
    fireEvent.click(screen.getByRole("button", { name: /حفظ \(3\)/ }));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect([...h.save.mock.calls[0][0]].sort()).toEqual(["u-1", "u-2", "u-3"]);
    expect(await screen.findByText(/اتحفظ — التشييك هينزل عند 3 شخص/)).toBeTruthy();
  });

  it("السوبر أدمن بيشوف ✓/✗ بس — من غير زرار الاختيار", async () => {
    h.state = { ...h.state, publisher: false, reporter: true };
    render(<AppCheckReportCard />);
    await screen.findByText("✓ 1");
    expect(screen.queryByRole("button", { name: /اختار مين يوصله التشييك/ })).toBeNull();
  });

  it("أي حد تاني ⇒ الكارت مابيظهرش", () => {
    h.state = { ...h.state, publisher: false, reporter: false };
    const { container } = render(<AppCheckReportCard />);
    expect(container.textContent).toBe("");
  });
});
