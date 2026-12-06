import { describe, expect, it } from "vitest";
import { convertTextToTns } from "../src/core/converter";
import { normalizeTiUnicode } from "../src/core/encoding";
import { extractTextFromProblemXml } from "../src/core/notepad-xml";
import {
  SUBSCRIPT_CHAR_MAP,
  SUPERSCRIPT_CHAR_MAP,
  TI_SYMBOLS,
  applySymbolToEditorText,
  searchTiSymbols,
} from "../src/core/symbols";
import { parseXmlTree } from "../src/core/xml-mini";
import { parseTnsArchive } from "../src/core/zip-tns";

describe("TI-Nspire Symbol Catalog & .tns Compatibility", () => {
  it("uses canonical TI-Nspire Unicode code points without problematic duplicates", () => {
    const findSym = (id: string) => TI_SYMBOLS.find((s) => s.id === id);

    expect(findSym("gr-mu")?.symbol.codePointAt(0)).toBe(0x03bc); // μ not µ (0x00B5)
    expect(findSym("phy-micro")?.symbol.codePointAt(0)).toBe(0x03bc);
    expect(findSym("gr-omega-hi")?.symbol.codePointAt(0)).toBe(0x03a9); // Ω not Ω (0x2126)
    expect(findSym("phy-ohm")?.symbol.codePointAt(0)).toBe(0x03a9);
    expect(findSym("gr-delta-hi")?.symbol.codePointAt(0)).toBe(0x0394); // Δ not ∆ (0x2206)
    expect(findSym("gr-epsilon")?.symbol.codePointAt(0)).toBe(0x03b5); // ε not ϵ
    expect(findSym("gr-phi-lo")?.symbol.codePointAt(0)).toBe(0x03c6); // φ not ϕ

    // External compatibility normalization
    expect(normalizeTiUnicode("\u00b5\u2126\u2206\u03f5\u03d5")).toBe("μΩΔεφ");
  });

  it("finds symbols by Polish, English, and diacritic-free aliases", () => {
    const queries = [
      ["epsilon", "ε"],
      ["eps", "ε"],
      ["micro", "μ"],
      ["mikro", "μ"],
      ["mu", "μ"],
      ["phi", "φ"],
      ["fi", "φ"],
      ["ohm", "Ω"],
      ["om", "Ω"],
      ["pierwiastek", "√"],
      ["sqrt", "√"],
      ["indeks", "xₙ"],
      ["potega", "xⁿ"],
      ["delta", "Δ"],
      ["nieskonczonosc", "∞"],
    ] as const;

    for (const [q, expectedGlyph] of queries) {
      const hits = searchTiSymbols(q);
      expect(hits.some((h) => h.symbol === expectedGlyph), `Query "${q}" should match ${expectedGlyph}`).toBe(true);
    }

    // "Uł" must put fraction (op-frac) at index 0, ahead of omega/pulsacja
    const ulHits = searchTiSymbols("Uł");
    expect(ulHits[0]?.id).toBe("op-frac");
  });

  it("handles nested LaTeX braces inside prose lines cleanly into .tns math boxes", () => {
    const res = convertTextToTns("Oblicz wartość \\frac{a^{2}}{b} oraz \\sqrt[3]{27}", {
      documentName: "zagniezdzone",
      mathMode: "smart",
    });
    const entries = parseTnsArchive(res.tnsBytes);
    const xml = entries[1].xmlText || "";
    const fmtxt = /<np:fmtxt>([\s\S]*?)<\/np:fmtxt>/.exec(xml)?.[1] || "";
    const unescaped = fmtxt
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&");
    expect(unescaped).toContain("0fraction");
    expect(unescaped).toContain("0power");
    expect(unescaped).toContain("0nroot");
  });

  it("applies symbols at caret and wraps/converts selected text accurately", () => {
    const muItem = TI_SYMBOLS.find((s) => s.id === "gr-mu")!;
    const midInsert = applySymbolToEditorText("C = 10 F", 7, 7, muItem);
    expect(midInsert.value).toBe("C = 10 μF");
    expect(midInsert.selectionStart).toBe(8);

    const sqrtItem = TI_SYMBOLS.find((s) => s.id === "op-sqrt")!;
    const wrappedRoot = applySymbolToEditorText("Oblicz x+1 teraz", 7, 10, sqrtItem);
    expect(wrappedRoot.value).toBe("Oblicz √(x+1) teraz");

    const cbrtItem = TI_SYMBOLS.find((s) => s.id === "op-cbrt")!;
    const wrappedCbrt = applySymbolToEditorText("v = 27", 4, 6, cbrtItem);
    expect(wrappedCbrt.value).toBe("v = \\sqrt[3]{27}");

    const supAction = TI_SYMBOLS.find((s) => s.id === "scr-action-sup")!;
    const supDigits = applySymbolToEditorText("10-6 m", 2, 4, supAction);
    expect(supDigits.value).toBe("10⁻⁶ m");

    const subAction = TI_SYMBOLS.find((s) => s.id === "scr-action-sub")!;
    const subLetters = applySymbolToEditorText("Umax = 5V", 1, 4, subAction);
    expect(subLetters.value).toBe("Uₘₐₓ = 5V");

    const subMixed = applySymbolToEditorText("Uwy = 5V", 1, 3, subAction);
    expect(subMixed.value).toBe("U_{wy} = 5V"); // 'w'/'y' have no Unicode glyph -> native _{wy}
  });

  it("exports EVERY symbol, subscript, superscript, and root into valid .tns without UTF-8 loss or double escaping", () => {
    const allLines = TI_SYMBOLS.map((s) => {
      if (s.scriptAction === "sup") return `Potęga dowolna: e^{x+1}, 10⁻⁶, xⁿ, xˣ`;
      if (s.scriptAction === "sub") return `Indeks dowolny: U_{max}, R_{we}, v₀, aₘ`;
      if (s.id === "op-cbrt") return `Sześcienny: \\sqrt[3]{27} = 3`;
      if (s.id === "op-fourthrt") return `Czwartego stopnia: \\sqrt[4]{16} = 2`;
      if (s.id === "op-frac") return `Ułamek: \\frac{\\mu_0 \\cdot N^2}{l}`;
      if (s.id === "op-abs") return `Moduł: M = |\\Delta \\Phi|`;
      return `${s.id}: ${s.symbol}`;
    });

    const fullText = [
      "# Test pełnego panelu symboli",
      ...allLines,
      `Wszystkie górne: ${Object.keys(SUPERSCRIPT_CHAR_MAP).join("")}`,
      `Wszystkie dolne: ${Object.keys(SUBSCRIPT_CHAR_MAP).join("")}`,
      `Znaki specjalne XML: a < b & c > d "e" 'f'`,
    ].join("\n");

    for (const mathMode of ["smart", "plain"] as const) {
      const res = convertTextToTns(fullText, {
        documentName: "pelny_zestaw",
        mathMode,
        wrapWidth: 0,
      });

      const entries = parseTnsArchive(res.tnsBytes);

      // Parse outer XML and inner fmtxt cleanly (proves zero broken/double-escaped XML)
      const roundtripParts: string[] = [];
      const unescapedParts: string[] = [];
      for (const entry of entries.filter((e) => /^Problem\d+\.xml$/i.test(e.name))) {
        const xml = entry.xmlText!;
        const fmtxt = /<np:fmtxt>([\s\S]*?)<\/np:fmtxt>/.exec(xml)?.[1] || "";
        const unescapedR2d = fmtxt
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/&amp;/g, "&");
        const r2dTree = parseXmlTree(unescapedR2d);
        expect(r2dTree.children.length).toBeGreaterThan(0);
        unescapedParts.push(unescapedR2d);

        const extractedRoundtrip = extractTextFromProblemXml(xml);
        expect(extractedRoundtrip).not.toContain("&amp;amp;");
        roundtripParts.push(extractedRoundtrip);
      }

      const fullRoundtrip = roundtripParts.join("\n");
      const fullR2d = unescapedParts.join("\n");
      expect(fullRoundtrip).toContain('a < b & c > d "e" \'f\'');
      expect(fullRoundtrip).toContain("Uₘₐₓ");
      expect(fullRoundtrip).toContain("R_{we}");

      // Verify every native Greek, operator, and physics symbol survived UTF-8 -> TIXC -> Method13 -> UTF-8 intact
      for (const sym of TI_SYMBOLS) {
        if (sym.compat === "native") {
          expect(fullR2d, `Missing native symbol ${sym.symbol} (${sym.id})`).toContain(sym.symbol);
        }
      }

      // Verify native TI.Notepad subscript & superscript encoding (fesub="-1", fesup="-1")
      expect(fullR2d).toContain('fesub="-1"');
      expect(fullR2d).toContain('fesup="-1"');
      expect(fullR2d).toContain("max");
      expect(fullR2d).toContain("x+1");

      if (mathMode === "smart") {
        expect(fullR2d).toContain("0fraction");
        expect(fullR2d).toContain("0nroot");
        expect(fullR2d).toContain("0abs");
        expect(fullR2d).toContain("0power");
        expect(fullR2d).toContain("0mathSubscript");
        // Verify \mu_0 got expanded to real Greek μ (not literal \mu)
        expect(fullR2d).not.toContain("\\mu");
      }
    }
  });
});
