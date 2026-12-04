import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { extractDocumentText } from "../src/core/extractors";

// Reverse CP1250 encoder helper for testing Polish Windows-1250 files
function encodePolishCp1250(text: string): Uint8Array {
  const map: Record<string, number> = {
    "Ą": 0xa5, "Ć": 0xc6, "Ę": 0xca, "Ł": 0xa3, "Ń": 0xd1, "Ó": 0xd3, "Ś": 0x8c, "Ź": 0x8f, "Ż": 0xaf,
    "ą": 0xb9, "ć": 0xe6, "ę": 0xea, "ł": 0xb3, "ń": 0xf1, "ó": 0xf3, "ś": 0x9c, "ź": 0x9f, "ż": 0xbf,
  };
  const bytes: number[] = [];
  for (const ch of text) {
    if (ch in map) bytes.push(map[ch]);
    else bytes.push(ch.charCodeAt(0) & 0xff);
  }
  return Uint8Array.from(bytes);
}

// Builds a minimal, strictly valid PDF 1.4 file with given ASCII lines
function createMinimalPdf(lines: string[]): Uint8Array {
  const contentOps = [
    "BT",
    "/F1 12 Tf",
    "50 750 Td",
    ...lines.map((l, idx) => `${idx > 0 ? "0 -18 Td " : ""}(${l.replace(/[()\\]/g, "\\$&")}) Tj`),
    "ET",
  ].join("\n");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentOps, "latin1")} >>\nstream\n${contentOps}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, "latin1"));
}

describe("Document Format Extractors", () => {
  it("decodes Polish TXT in both UTF-8 and Windows-1250", async () => {
    const sample = "Zażółć gęślą jaźń — fizyka i matematyka";
    const utfRes = await extractDocumentText("notatki.txt", new TextEncoder().encode(sample));
    expect(utfRes.text).toBe(sample);
    expect(utfRes.encoding).toBe("utf-8");

    const cpBytes = encodePolishCp1250("Zażółć gęślą jaźń");
    const cpRes = await extractDocumentText("stare_notatki.txt", cpBytes);
    expect(cpRes.text).toBe("Zażółć gęślą jaźń");
    expect(cpRes.encoding).toBe("windows-1250");
  });

  it("extracts RTF with Polish CP1250 escapes and Unicode escapes while skipping metadata", async () => {
    const rtf =
      "{\\rtf1\\ansi\\ansicpg1250{\\fonttbl{\\f0 Arial;}}{\\colortbl;\\red0\\green0\\blue0;}" +
      "Nag\\u322?\\'f3wek: za\\'bf\\'f3\\'b3\\'e6 g\\'ea\\'9cl\\'b9 ja\\'9f\\'f1\\par Druga linia}";
    const res = await extractDocumentText("arkusz.rtf", Buffer.from(rtf, "latin1"));
    expect(res.format).toBe("rtf");
    expect(res.text).toContain("Nagłówek: zażółć gęślą jaźń");
    expect(res.text).toContain("Druga linia");
    expect(res.text).not.toContain("Arial");
  });

  it("extracts DOCX paragraphs, headings, tables, and OMML math equations", async () => {
    const zip = new JSZip();
    const docXml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
      'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">' +
      "<w:body>" +
      '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Wzory fizyczne</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t>Energia kinetyczna: </w:t></w:r>' +
      "<m:oMath><m:r><m:t>E=</m:t></m:r><m:f><m:num><m:sSup><m:e><m:r><m:t>mv</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:num><m:den><m:r><m:t>2</m:t></m:r></m:den></m:f></m:oMath>" +
      "</w:p>" +
      "<w:tbl><w:tr>" +
      "<w:tc><w:p><w:r><w:t>Symbol</w:t></w:r></w:p></w:tc>" +
      "<w:tc><w:p><w:r><w:t>Jednostka</w:t></w:r></w:p></w:tc>" +
      "</w:tr><w:tr>" +
      "<w:tc><w:p><w:r><w:t>E</w:t></w:r></w:p></w:tc>" +
      "<w:tc><w:p><w:r><w:t>Dżul [J]</w:t></w:r></w:p></w:tc>" +
      "</w:tr></w:tbl>" +
      "</w:body></w:document>";
    zip.file("word/document.xml", docXml);
    const docxBytes = await zip.generateAsync({ type: "uint8array" });

    const res = await extractDocumentText("wzory.docx", docxBytes);
    expect(res.format).toBe("docx");
    expect(res.text).toContain("# Wzory fizyczne");
    expect(res.text).toContain("$E=\\frac{mv^{2}}{2}$");
    expect(res.text).toContain("Symbol | Jednostka");
    expect(res.text).toContain("E | Dżul [J]");
  });

  it("extracts ODT and XLSX documents offline", async () => {
    const odtZip = new JSZip();
    odtZip.file(
      "content.xml",
      '<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text><text:h text:outline-level="1">Tytuł ODT</text:h><text:p>Treść z polskimi znakami: ąćęłńóśźż</text:p></office:text></office:body></office:document-content>'
    );
    const odtRes = await extractDocumentText("notatka.odt", await odtZip.generateAsync({ type: "uint8array" }));
    expect(odtRes.text).toContain("# Tytuł ODT");
    expect(odtRes.text).toContain("Treść z polskimi znakami: ąćęłńóśźż");

    const xlsxZip = new JSZip();
    xlsxZip.file(
      "xl/sharedStrings.xml",
      '<sst><si><t>Wzór</t></si><si><t>Opis</t></si></sst>'
    );
    xlsxZip.file("xl/workbook.xml", '<workbook><sheets><sheet name="Fizyka"/></sheets></workbook>');
    xlsxZip.file(
      "xl/worksheets/sheet1.xml",
      '<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row><c r="A2" t="inlineStr"><is><t>F=ma</t></is></c><c r="B2"><v>2</v></c></row></sheetData></worksheet>'
    );
    const xlsxRes = await extractDocumentText("dane.xlsx", await xlsxZip.generateAsync({ type: "uint8array" }));
    expect(xlsxRes.text).toContain("=== Fizyka ===");
    expect(xlsxRes.text).toContain("Wzór |  | Opis");
    expect(xlsxRes.text).toContain("F=ma | 2");
  });

  it("extracts CSV (semicolon), HTML, and TDP (plain, XML, and PDF-disguised)", async () => {
    const csvRes = await extractDocumentText(
      "tabela.csv",
      new TextEncoder().encode('Parametr;Wartość;"Opis; dokładny"\nm;10;"Masa próbki"')
    );
    expect(csvRes.text).toBe("Parametr | Wartość | Opis; dokładny\nm | 10 | Masa próbki");

    const htmlRes = await extractDocumentText(
      "strona.html",
      new TextEncoder().encode("<html><head><style>body{}</style></head><body><h1>Wzór</h1><p>P = U &middot; I</p></body></html>")
    );
    expect(htmlRes.text).toContain("# Wzór");
    expect(htmlRes.text).toContain("P = U · I");

    const tdpText = await extractDocumentText(
      "parametry.tdp",
      new TextEncoder().encode("# Komentarz\nalpha 1.25\nbeta 2.50")
    );
    expect(tdpText.format).toBe("tdp");
    expect(tdpText.text).toContain("alpha 1.25");

    const pdfBytes = createMinimalPdf(["First PDF line", "E = m * c^2"]);
    const pdfRes = await extractDocumentText("sample.pdf", pdfBytes);
    expect(pdfRes.format).toBe("pdf");
    expect(pdfRes.text).toContain("First PDF line");
    expect(pdfRes.text).toContain("E = m * c^2");

    const tdpPdfRes = await extractDocumentText("renamed.tdp", pdfBytes);
    expect(tdpPdfRes.format).toBe("tdp");
    expect(tdpPdfRes.text).toContain("First PDF line");
  });
});
