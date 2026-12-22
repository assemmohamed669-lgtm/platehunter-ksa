// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  OVERLAY_SCROLL_FIX_FOR_ALL, OVERLAY_SCROLL_ATTR, overlayScrollFixFor, applyOverlayScrollFix,
} from "@/lib/overlayScrollFix";

/**
 * 📜 المالك (٢١ ديسمبر ٢٠٢٦): «لو فاتح القائمه الجانبيه … وبنزل تحت … لما القايمه تجيب اخرها الصفحه اللي واراها تتحرك ونفس
 * الكلام دة بيحصل لما اضيف مستخدم جديد واعمل سكرول لتحت الاقي قايمه المستخدمين اللي في خلف الصفحه تتحرك».
 * السبب: الموبايل بيكمّل السكرول على الصفحة لما القايمة/النافذة توصل لآخرها (scroll chaining).
 * الحل مرة واحدة لكل القوايم والنوافذ: (١) السكرول جوّاها مايعدّيش، (٢) الصفحة اللي وراها ثابتة طول ما فيه نافذة مفتوحة.
 */
const css = readFileSync("app/globals.css", "utf8").replace(/\r\n/g, "\n");
const SEL = `html[${OVERLAY_SCROLL_ATTR}="1"]`;

describe("🔴 مين بياخده", () => {
  it("🔴 السوبر أدمن الأول", () => {
    expect(OVERLAY_SCROLL_FIX_FOR_ALL).toBe(false);
    expect(overlayScrollFixFor(true)).toBe(true);
    expect(overlayScrollFixFor(false)).toBe(false);
  });
  it("🔴 العلامة على <html>", () => {
    applyOverlayScrollFix(true);
    expect(document.documentElement.getAttribute(OVERLAY_SCROLL_ATTR)).toBe("1");
    applyOverlayScrollFix(false);
    expect(document.documentElement.hasAttribute(OVERLAY_SCROLL_ATTR)).toBe(false);
  });
});

describe("🔴 القاعدة (app/globals.css)", () => {
  it("🔴 السكرول جوّه القايمة الجانبية والنوافذ مايعدّيش للصفحة", () => {
    for (const s of [".fixed .overflow-y-auto", ".fixed .overflow-auto", ".fixed.overflow-y-auto", ".fixed.overflow-auto"]) {
      expect(css).toContain(`${SEL} ${s}`);
    }
    expect(css).toMatch(/overscroll-behavior: contain;/);
  });
  it("🔴 الصفحة اللي ورا ثابتة طول ما فيه نافذة مفتوحة (الخلفية السودا) — ومش مع الزينة اللي مابتتلمسش", () => {
    const lock = `${SEL}:has(.fixed.inset-0:not(.pointer-events-none))`;
    expect(css).toContain(`${lock},\n${lock} body {`);
    const block = css.slice(css.indexOf(`${lock},`));
    expect(block.slice(0, block.indexOf("}"))).toMatch(/overflow: hidden;/);
  });
  it("🔴 مفيش حاجة بتتغيّر عند اللي مش واخده (كل القواعد ورا العلامة)", () => {
    const start = css.indexOf("📜 السكرول جوّه القايمة الجانبية");
    expect(start).toBeGreaterThan(0);
    const block = css.slice(start, css.indexOf("/*", start + 10));
    const selectors = block.split("\n").filter((l) => /^[^ /*].*[{,]\s*$/.test(l));
    expect(selectors.length).toBeGreaterThan(4);
    for (const s of selectors) expect(s.startsWith(SEL), s).toBe(true);
  });
  it("🔴 الزينة اللي فوق الشاشة كلها (العجلة) مابتقفلش الصفحة", () => {
    expect(readFileSync("components/FortuneWheel.tsx", "utf8")).toMatch(/pointer-events-none fixed inset-0/);
  });
});

describe("🔴 التوصيل", () => {
  it("🔴 البرنامج (من البروفايل)", () => {
    expect(readFileSync("app/(app)/layout.tsx", "utf8")).toMatch(/applyOverlayScrollFix\(overlayScrollFixFor\(rp\?\.is_super === true\)\)/);
  });
  it("🔴 صفحة الإدارة (نافذة «مستخدم جديد»)", () => {
    const src = readFileSync("app/admin/layout.tsx", "utf8");
    expect(src).toMatch(/select\("role, is_super"\)/);
    expect(src).toMatch(/applyOverlayScrollFix\(overlayScrollFixFor\(/);
  });
});
