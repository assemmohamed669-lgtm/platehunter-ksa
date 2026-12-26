import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const results = vi.fn();
vi.mock("@/lib/certificate", () => ({
  findCertificate: async () => ({ results: results(), scanned: 0 }),
  fetchCertBlob: async () => null, openCertBlob: async () => {}, shareCertBlob: async () => {},
}));
import CertificateSearch from "@/components/CertificateSearch";
afterEach(cleanup);
const search = async () => {
  render(<CertificateSearch />);
  fireEvent.change(screen.getByPlaceholderText(/رقم اللوحة/), { target: { value: "س ر ح 5771" } });
  fireEvent.click(screen.getByText("بحث"));
};

describe("نتيجة البحث: تاريخ الإصدار و«الأحدث»", () => {
  it("🔴 شهادتين ⇒ التاريخ جنب كل واحدة و«الأحدث» على الأولى بس", async () => {
    results.mockReturnValue([
      { id: "N", name: "REPO-290-00284592.pdf", link: null, issued: "26/10/2026" },
      { id: "O", name: "REPO-290-00272445.pdf", link: null, issued: "14/09/2026" }]);
    await search();
    expect(await screen.findByText(/26\/10\/2026/)).toBeTruthy();
    expect(screen.getByText(/14\/09\/2026/)).toBeTruthy();
    expect(screen.getAllByText("الأحدث")).toHaveLength(1);
  });
  it("واحدة بس ⇒ من غير «الأحدث»", async () => {
    results.mockReturnValue([{ id: "N", name: "REPO-1-1.pdf", link: null, issued: "26/10/2026" }]);
    await search();
    await screen.findByText(/26\/10\/2026/);
    expect(screen.queryByText("الأحدث")).toBeNull();
  });
  it("🛑 من غير تواريخ (المندوب العادي) ⇒ زي الأول", async () => {
    results.mockReturnValue([{ id: "N", name: "a.pdf", link: null }, { id: "O", name: "b.pdf", link: null }]);
    await search();
    await screen.findByText(/a\.pdf/);
    expect(screen.queryByText("الأحدث")).toBeNull();
    expect(screen.queryByText(/تاريخ الإصدار/)).toBeNull();
  });
});
