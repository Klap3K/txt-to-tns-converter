import { describe, expect, it } from "vitest";
import { convertFileToTns, convertTextToTns } from "../src/core/converter";
import { parseTnsArchive } from "../src/core/zip-tns";

describe("Converter & Smart Formatting", () => {
  it("splits documents larger than 11500 chars into multiple ProblemN.xml pages", () => {
    const para = "To jest akapit testowy zawierający polskie znaki ąćęłńóśźż oraz cyfry 12345. ".repeat(10);
    const bigText = Array.from({ length: 25 }, (_, i) => `Akapit ${i + 1}\n${para}`).join("\n\n");
    expect(bigText.length).toBeGreaterThan(18000);

    const result = convertTextToTns(bigText, {
      documentName: "duzy_dokument",
      maxCharsPerPage: 10000,
    });

    expect(result.problemCount).toBeGreaterThanOrEqual(2);
    const entries = parseTnsArchive(result.tnsBytes);
    expect(entries.length).toBe(result.problemCount + 1);
    expect(entries[0].name).toBe("Document.xml");
    expect(entries[1].name).toBe("Problem1.xml");
    expect(entries[2].name).toBe("Problem2.xml");
    for (const page of result.pages) {
      expect(page.charCount).toBeLessThanOrEqual(10000);
    }
  });

  it("renders smart 2D math boxes when enabled and plain leaves when disabled", () => {
    const text = "# Wzory\n1. L = \\frac{\\mu_0 \\cdot N^2 \\cdot S}{l}\n2. SEM = N * |\\frac{\\Delta \\Phi}{\\Delta t}|";
    const smart = convertTextToTns(text, { documentName: "wzory", mathMode: "smart" });
    const parsedSmart = parseTnsArchive(smart.tnsBytes);
    const xmlSmart = parsedSmart[1].xmlText || "";
    expect(xmlSmart).toContain("1keyword");
    expect(xmlSmart).toContain("0fraction");
    expect(xmlSmart).toContain("0power");
    expect(xmlSmart).toContain("0mathSubscript");
    expect(xmlSmart).toContain("0abs");

    const plain = convertTextToTns(text, { documentName: "wzory", mathMode: "plain" });
    const parsedPlain = parseTnsArchive(plain.tnsBytes);
    const xmlPlain = parsedPlain[1].xmlText || "";
    expect(xmlPlain).not.toContain("0fraction");
    expect(xmlPlain).toContain("1word");
  });

  it("supports converting an existing .tns back into readable preview/re-conversion", async () => {
    const initial = convertTextToTns("Notatka startowa: F = m * a", {
      documentName: "fizyka",
      mathMode: "plain",
    });
    const roundtrip = await convertFileToTns("fizyka.tns", initial.tnsBytes);
    expect(roundtrip.detectedFormat).toBe("tns");
    expect(roundtrip.extractedText).toContain("Notatka startowa: F = m * a");
  });
});
