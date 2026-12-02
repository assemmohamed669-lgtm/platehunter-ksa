/**
 * 🎙️ (المالك ٢ ديسمبر: «يلا اعمله خلينا نشوف») عادل عطية — «مستني ومياخدش لوحات» ١/١٢ ١١:٣٣م: الميك «شغّال» والوسيط تمام، بس
 * بوابة السكوت رفضت كل حاجة والكاشف ماسمعش كلام. الصندوق مابيقولش **الصوت كان واطي قد إيه** ⇒ سطر `rv2-level` كل ١٠ث
 * (عادل بس): مستوى الخام والمعالج + نسبة الأصفار (سكوت رقمي) + الكاشف سامع كلام؟ + كام نافذة اترفضت سكوت.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { MIC_LEVEL_DIAG_IDS, MIC_LEVEL_EVERY_MS, MicLevelMeter, micLevelDiagFor } from "@/lib/micLevelDiag";

const ADEL = "b6c7d5a7-e967-4d80-9265-3b1a42795c9e";

describe("مين", () => {
  it("عادل عطية بس — أي حد تاني (أو من غير حساب) لأ", () => {
    expect(MIC_LEVEL_DIAG_IDS).toEqual([ADEL]);
    expect(micLevelDiagFor(ADEL)).toBe(true);
    expect(micLevelDiagFor("a32ad070-d248-4308-b6d2-64dba81b2b96")).toBe(false);
    expect(micLevelDiagFor(null)).toBe(false);
    expect(micLevelDiagFor(undefined)).toBe(false);
    expect(micLevelDiagFor("")).toBe(false);
  });
  it("كل ١٠ث", () => {
    expect(MIC_LEVEL_EVERY_MS).toBe(10_000);
  });
});

describe("MicLevelMeter — الأرقام", () => {
  it("موجة ثابتة: القمة والـRMS بالـdB", () => {
    const m = new MicLevelMeter();
    const c = new Float32Array(1600);
    for (let i = 0; i < c.length; i++) c[i] = 0.5 * Math.sin((2 * Math.PI * (i + 0.25)) / 32);   // من غير صفر بالظبط
    m.addRaw(c);
    m.addProc(c.map((x) => x * 2));
    const s = m.snapshot();
    expect(s.rawPeakDb).toBeCloseTo(-6.0, 1);           // ٠.٥ ⇒ ‎-6dB
    expect(s.rawRmsDb).toBeCloseTo(-9.0, 1);            // ٠.٥/√٢ ⇒ ‎-9dB
    expect(s.procPeakDb).toBeCloseTo(0, 1);
    expect(s.rawZeroPct).toBe(0);
    expect(s.rawSec).toBeCloseTo(0.1, 3);
  });

  it("سكوت رقمي (أصفار) ⇒ ١٠٠٪ أصفار وأوطى رقم (مش ‎-Infinity‎)", () => {
    const m = new MicLevelMeter();
    m.addRaw(new Float32Array(1600));
    const s = m.snapshot();
    expect(s.rawZeroPct).toBe(100);
    expect(s.rawPeakDb).toBe(-120);
    expect(s.rawRmsDb).toBe(-120);
    expect(Number.isFinite(s.procRmsDb)).toBe(true);
    expect(s.procSec).toBe(0);
  });

  it("بيبدأ من الأول بعد كل لقطة", () => {
    const m = new MicLevelMeter();
    m.addRaw(new Float32Array(1600).fill(0.9));
    m.snapshot();
    m.addRaw(new Float32Array(1600).fill(0.01));
    const s = m.snapshot();
    expect(s.rawPeakDb).toBeCloseTo(-40, 1);
  });

  it("أرقام عشرية واحدة (السطر صغير)", () => {
    const m = new MicLevelMeter();
    m.addRaw(new Float32Array([0.123456, -0.2, 0.05, 0]));
    const s = m.snapshot();
    for (const v of [s.rawPeakDb, s.rawRmsDb, s.rawZeroPct]) expect(Math.round(v * 10) / 10).toBe(v);
  });
});

describe("الربط — من غير ما يغيّر حاجة لأي حد تاني", () => {
  const E = readFileSync(path.join(process.cwd(), "lib/voicexEngine.ts"), "utf8").replace(/\r\n/g, "\n");
  const P = readFileSync(path.join(process.cwd(), "app/(app)/registration-v2/page.tsx"), "utf8").replace(/\r\n/g, "\n");

  it("المحرّك: المقياس بيتعمل **بس** لو الصفحة طلبته — والخام بيتربط بس ساعتها", () => {
    expect(E).toMatch(/const meter = typeof opts\.onMicStats === "function" \? new MicLevelMeter\(\) : null;/);
    expect(E).toMatch(/\.\.\.\(meter \? \{ onRawChunk: \(pcm: Float32Array\) => \{ try \{ meter\.addRaw\(pcm\); \} catch \{ \/\* ignore \*\/ \} \} \} : \{\}\)/);
    expect(E).toMatch(/onChunk: \(pcm, startSec\) => \{ try \{ vad\?\.push\(pcm, startSec\); \} catch \{ \/\* ignore \*\/ \} if \(meter\) \{ try \{ meter\.addProc\(pcm\); \} catch \{ \/\* ignore \*\/ \} \} \},/);
  });

  it("المحرّك: رفض السكوت بيتعد، والمؤقّت بيقف مع الإيقاف", () => {
    expect(E).toMatch(/if \(q && !audioPregate\(q\)\.accept\) \{ if \(meter\) gatedSinceStats \+= 1; opts\.onSkip\?\.\("silence_gate"\); return null; \}/);
    expect(E).toMatch(/clearInterval\(segTimer\);\s*clearInterval\(drainTimer\);\s*if \(statsTimer\) clearInterval\(statsTimer\);/);
  });

  it("الصفحة: عادل بس ⇒ سطر `rv2-level` في الصندوق", () => {
    expect(P).toMatch(/\.\.\.\(micLevelDiagFor\(telAgentId\) \? \{ onMicStats: \(s: MicStats\) => \{ try \{ diagNote\("rv2-level", \{ \.\.\.s \}\); \} catch \{ \/\* ignore \*\/ \} \} \} : \{\}\),/);
  });
});
