export type SymbolCategoryId = "greek" | "scripts" | "roots_ops" | "physics";

export type TiCompatKind = "native" | "ti-sub-sup" | "mathbox";

export interface TiSymbolItem {
  id: string;
  symbol: string;
  insertText: string;
  label: string;
  description: string;
  category: SymbolCategoryId;
  aliases: string[];
  compat: TiCompatKind;
  compatNote?: string;
  /** Optional wrapper template when text is selected (or cursor placed inside) */
  wrapBefore?: string;
  wrapAfter?: string;
  /** Optional action mode for converting selection to sub/superscript */
  scriptAction?: "sub" | "sup";
}

export const SUBSCRIPT_CHAR_MAP: Record<string, string> = {
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4",
  "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
  "₊": "+", "₋": "-", "₌": "=", "₍": "(", "₎": ")",
  "ₐ": "a", "ₑ": "e", "ₕ": "h", "ᵢ": "i", "ⱼ": "j",
  "ₖ": "k", "ₗ": "l", "ₘ": "m", "ₙ": "n", "ₒ": "o",
  "ₚ": "p", "ᵣ": "r", "ₛ": "s", "ₜ": "t", "ᵤ": "u",
  "ᵥ": "v", "ₓ": "x",
};

export const SUPERSCRIPT_CHAR_MAP: Record<string, string> = {
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4",
  "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
  "⁺": "+", "⁻": "-", "⁼": "=", "⁽": "(", "⁾": ")",
  "ⁿ": "n", "ⁱ": "i", "ˣ": "x",
};

export const ASCII_TO_SUBSCRIPT: Record<string, string> = Object.fromEntries(
  Object.entries(SUBSCRIPT_CHAR_MAP).map(([uni, asc]) => [asc, uni])
);

export const ASCII_TO_SUPERSCRIPT: Record<string, string> = Object.fromEntries(
  Object.entries(SUPERSCRIPT_CHAR_MAP).map(([uni, asc]) => [asc, uni])
);

export const SYMBOL_CATEGORIES: Array<{ id: SymbolCategoryId; title: string }> = [
  { id: "greek", title: "Greckie" },
  { id: "scripts", title: "Indeksy i potęgi" },
  { id: "roots_ops", title: "Pierwiastki i działania" },
  { id: "physics", title: "Fizyka i elektronika" },
];

export const TI_SYMBOLS: TiSymbolItem[] = [
  // ── 1. GRECKIE (oficjalne punkty kodowe TI-Nspire) ─────────
  {
    id: "gr-alpha",
    symbol: "α",
    insertText: "α",
    label: "alfa",
    description: "α — alfa",
    category: "greek",
    aliases: ["alpha", "alfa", "kat"],
    compat: "native",
  },
  {
    id: "gr-beta",
    symbol: "β",
    insertText: "β",
    label: "beta",
    description: "β — beta",
    category: "greek",
    aliases: ["beta"],
    compat: "native",
  },
  {
    id: "gr-gamma",
    symbol: "γ",
    insertText: "γ",
    label: "gamma",
    description: "γ — gamma",
    category: "greek",
    aliases: ["gamma"],
    compat: "native",
  },
  {
    id: "gr-delta-lo",
    symbol: "δ",
    insertText: "δ",
    label: "delta (mała)",
    description: "δ — delta mała",
    category: "greek",
    aliases: ["delta", "mala delta"],
    compat: "native",
  },
  {
    id: "gr-delta-hi",
    symbol: "Δ",
    insertText: "Δ",
    label: "Delta (różnica)",
    description: "Δ — Delta / przyrost",
    category: "greek",
    aliases: ["delta", "duza delta", "przyrost", "roznica"],
    compat: "native",
  },
  {
    id: "gr-epsilon",
    symbol: "ε",
    insertText: "ε",
    label: "epsilon",
    description: "ε — epsilon",
    category: "greek",
    aliases: ["epsilon", "eps", "przenikalnosc", "sem"],
    compat: "native",
  },
  {
    id: "gr-zeta",
    symbol: "ζ",
    insertText: "ζ",
    label: "dzeta",
    description: "ζ — dzeta",
    category: "greek",
    aliases: ["zeta", "dzeta"],
    compat: "native",
  },
  {
    id: "gr-eta",
    symbol: "η",
    insertText: "η",
    label: "eta (sprawność)",
    description: "η — eta / sprawność",
    category: "greek",
    aliases: ["eta", "sprawnosc", "lepkosc"],
    compat: "native",
  },
  {
    id: "gr-theta",
    symbol: "θ",
    insertText: "θ",
    label: "theta",
    description: "θ — theta / kąt",
    category: "greek",
    aliases: ["theta", "teta", "kat"],
    compat: "native",
  },
  {
    id: "gr-iota",
    symbol: "ι",
    insertText: "ι",
    label: "jota",
    description: "ι — jota",
    category: "greek",
    aliases: ["iota", "jota"],
    compat: "native",
  },
  {
    id: "gr-kappa",
    symbol: "κ",
    insertText: "κ",
    label: "kappa",
    description: "κ — kappa",
    category: "greek",
    aliases: ["kappa"],
    compat: "native",
  },
  {
    id: "gr-lambda",
    symbol: "λ",
    insertText: "λ",
    label: "lambda",
    description: "λ — lambda / długość fali",
    category: "greek",
    aliases: ["lambda", "dlugosc fali"],
    compat: "native",
  },
  {
    id: "gr-mu",
    symbol: "μ",
    insertText: "μ",
    label: "mi / mikro",
    description: "μ — mikro / mi",
    category: "greek",
    aliases: ["mu", "mi", "micro", "mikro", "tarcie", "przenikalnosc"],
    compat: "native",
  },
  {
    id: "gr-nu",
    symbol: "ν",
    insertText: "ν",
    label: "ni (częstotliwość)",
    description: "ν — ni / częstotliwość",
    category: "greek",
    aliases: ["nu", "ni", "czestotliwosc"],
    compat: "native",
  },
  {
    id: "gr-xi",
    symbol: "ξ",
    insertText: "ξ",
    label: "ksi",
    description: "ξ — ksi",
    category: "greek",
    aliases: ["xi", "ksi"],
    compat: "native",
  },
  {
    id: "gr-pi",
    symbol: "π",
    insertText: "π",
    label: "pi",
    description: "π — pi (3.14159…)",
    category: "greek",
    aliases: ["pi", "ludolfina"],
    compat: "native",
  },
  {
    id: "gr-rho",
    symbol: "ρ",
    insertText: "ρ",
    label: "ro (gęstość)",
    description: "ρ — ro / gęstość / opór wł.",
    category: "greek",
    aliases: ["rho", "ro", "gestosc", "rezystywnosc"],
    compat: "native",
  },
  {
    id: "gr-sigma-lo",
    symbol: "σ",
    insertText: "σ",
    label: "sigma (mała)",
    description: "σ — sigma mała / naprężenie",
    category: "greek",
    aliases: ["sigma", "odchylenie", "naprezenie"],
    compat: "native",
  },
  {
    id: "gr-sigma-hi",
    symbol: "Σ",
    insertText: "Σ",
    label: "Sigma (duża)",
    description: "Σ — Sigma wielka",
    category: "greek",
    aliases: ["sigma", "duza sigma", "suma"],
    compat: "native",
  },
  {
    id: "gr-tau",
    symbol: "τ",
    insertText: "τ",
    label: "tau",
    description: "τ — tau / stała czasowa",
    category: "greek",
    aliases: ["tau", "stala czasowa", "moment"],
    compat: "native",
  },
  {
    id: "gr-phi-lo",
    symbol: "φ",
    insertText: "φ",
    label: "fi (małe)",
    description: "φ — fi / faza / kąt",
    category: "greek",
    aliases: ["phi", "fi", "faza", "kat"],
    compat: "native",
  },
  {
    id: "gr-phi-hi",
    symbol: "Φ",
    insertText: "Φ",
    label: "Fi (strumień)",
    description: "Φ — Fi / strumień",
    category: "greek",
    aliases: ["phi", "fi", "duze fi", "strumien"],
    compat: "native",
  },
  {
    id: "gr-chi",
    symbol: "χ",
    insertText: "χ",
    label: "chi",
    description: "χ — chi",
    category: "greek",
    aliases: ["chi"],
    compat: "native",
  },
  {
    id: "gr-psi",
    symbol: "ψ",
    insertText: "ψ",
    label: "psi",
    description: "ψ — psi",
    category: "greek",
    aliases: ["psi"],
    compat: "native",
  },
  {
    id: "gr-omega-lo",
    symbol: "ω",
    insertText: "ω",
    label: "omega (pulsacja)",
    description: "ω — omega mała / pulsacja",
    category: "greek",
    aliases: ["omega", "pulsacja", "predkosc katowa"],
    compat: "native",
  },
  {
    id: "gr-omega-hi",
    symbol: "Ω",
    insertText: "Ω",
    label: "Omega (om)",
    description: "Ω — Omega / om",
    category: "greek",
    aliases: ["omega", "ohm", "om", "rezystancja", "opor"],
    compat: "native",
  },
  {
    id: "gr-gamma-hi",
    symbol: "Γ",
    insertText: "Γ",
    label: "Gamma (duża)",
    description: "Γ — Gamma wielka",
    category: "greek",
    aliases: ["gamma", "duza gamma"],
    compat: "native",
  },
  {
    id: "gr-theta-hi",
    symbol: "Θ",
    insertText: "Θ",
    label: "Theta (duża)",
    description: "Θ — Theta wielka",
    category: "greek",
    aliases: ["theta", "duza theta"],
    compat: "native",
  },
  {
    id: "gr-lambda-hi",
    symbol: "Λ",
    insertText: "Λ",
    label: "Lambda (duża)",
    description: "Λ — Lambda wielka",
    category: "greek",
    aliases: ["lambda", "duza lambda"],
    compat: "native",
  },
  {
    id: "gr-psi-hi",
    symbol: "Ψ",
    insertText: "Ψ",
    label: "Psi (duża)",
    description: "Ψ — Psi wielka",
    category: "greek",
    aliases: ["psi", "duza psi"],
    compat: "native",
  },

  // ── 2. INDEKSY I POTĘGI (konwertowane natywnie przez fesub/fesup i 0power/0mathSubscript) ──
  {
    id: "scr-action-sup",
    symbol: "xⁿ",
    insertText: "^{}",
    wrapBefore: "^{",
    wrapAfter: "}",
    scriptAction: "sup",
    label: "Potęga / indeks górny",
    description: "xⁿ — Zamień zaznaczenie na indeks górny lub wstaw ^{…}",
    category: "scripts",
    aliases: ["potega", "indeks gorny", "superscript", "power", "wykladnik", "do potegi"],
    compat: "ti-sub-sup",
    compatNote: "Zapis natywny TI.Notepad (fesup / 0power)",
  },
  {
    id: "scr-action-sub",
    symbol: "xₙ",
    insertText: "_{}",
    wrapBefore: "_{",
    wrapAfter: "}",
    scriptAction: "sub",
    label: "Indeks dolny",
    description: "xₙ — Zamień zaznaczenie na indeks dolny lub wstaw _{…}",
    category: "scripts",
    aliases: ["indeks", "indeks dolny", "subscript", "dolny"],
    compat: "ti-sub-sup",
    compatNote: "Zapis natywny TI.Notepad (fesub / 0mathSubscript)",
  },
  ...["⁰", "¹", "²", "³", "⁴", "⁵", "⁶", "⁷", "⁸", "⁹"].map((ch, idx): TiSymbolItem => ({
    id: `sup-${idx}`,
    symbol: ch,
    insertText: ch,
    label: `potęga ${idx}`,
    description: `${ch} — indeks górny ${idx}`,
    category: "scripts",
    aliases: ["potega", "indeks gorny", "superscript", String(idx), idx === 2 ? "kwadrat" : idx === 3 ? "szescian" : ""],
    compat: "ti-sub-sup",
  })),
  {
    id: "sup-plus",
    symbol: "⁺",
    insertText: "⁺",
    label: "górny plus",
    description: "⁺ — indeks górny plus",
    category: "scripts",
    aliases: ["potega", "plus", "gorny plus", "superscript"],
    compat: "ti-sub-sup",
  },
  {
    id: "sup-minus",
    symbol: "⁻",
    insertText: "⁻",
    label: "górny minus",
    description: "⁻ — indeks górny minus",
    category: "scripts",
    aliases: ["potega", "minus", "gorny minus", "ujemna potega", "superscript"],
    compat: "ti-sub-sup",
  },
  {
    id: "sup-eq",
    symbol: "⁼",
    insertText: "⁼",
    label: "górne =",
    description: "⁼ — indeks górny równa się",
    category: "scripts",
    aliases: ["potega", "rowna", "superscript"],
    compat: "ti-sub-sup",
  },
  {
    id: "sup-lp",
    symbol: "⁽",
    insertText: "⁽",
    label: "górny (",
    description: "⁽ — nawias górny lewy",
    category: "scripts",
    aliases: ["potega", "nawias", "superscript"],
    compat: "ti-sub-sup",
  },
  {
    id: "sup-rp",
    symbol: "⁾",
    insertText: "⁾",
    label: "górny )",
    description: "⁾ — nawias górny prawy",
    category: "scripts",
    aliases: ["potega", "nawias", "superscript"],
    compat: "ti-sub-sup",
  },
  {
    id: "sup-n",
    symbol: "ⁿ",
    insertText: "ⁿ",
    label: "górne n",
    description: "ⁿ — wykładnik n",
    category: "scripts",
    aliases: ["potega", "n", "do n", "superscript"],
    compat: "ti-sub-sup",
  },
  {
    id: "sup-x",
    symbol: "ˣ",
    insertText: "ˣ",
    label: "górne x",
    description: "ˣ — wykładnik x",
    category: "scripts",
    aliases: ["potega", "x", "do x", "superscript"],
    compat: "ti-sub-sup",
  },
  {
    id: "sup-i",
    symbol: "ⁱ",
    insertText: "ⁱ",
    label: "górne i",
    description: "ⁱ — wykładnik i",
    category: "scripts",
    aliases: ["potega", "i", "superscript"],
    compat: "ti-sub-sup",
  },
  ...["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"].map((ch, idx): TiSymbolItem => ({
    id: `sub-${idx}`,
    symbol: ch,
    insertText: ch,
    label: `indeks ${idx}`,
    description: `${ch} — indeks dolny ${idx}`,
    category: "scripts",
    aliases: ["indeks", "indeks dolny", "subscript", String(idx)],
    compat: "ti-sub-sup",
  })),
  {
    id: "sub-plus",
    symbol: "₊",
    insertText: "₊",
    label: "dolny plus",
    description: "₊ — indeks dolny plus",
    category: "scripts",
    aliases: ["indeks", "dolny plus", "subscript"],
    compat: "ti-sub-sup",
  },
  {
    id: "sub-minus",
    symbol: "₋",
    insertText: "₋",
    label: "dolny minus",
    description: "₋ — indeks dolny minus",
    category: "scripts",
    aliases: ["indeks", "dolny minus", "subscript"],
    compat: "ti-sub-sup",
  },
  {
    id: "sub-eq",
    symbol: "₌",
    insertText: "₌",
    label: "dolne =",
    description: "₌ — indeks dolny równa się",
    category: "scripts",
    aliases: ["indeks", "rowna", "subscript"],
    compat: "ti-sub-sup",
  },
  {
    id: "sub-lp",
    symbol: "₍",
    insertText: "₍",
    label: "dolny (",
    description: "₍ — nawias dolny lewy",
    category: "scripts",
    aliases: ["indeks", "nawias", "subscript"],
    compat: "ti-sub-sup",
  },
  {
    id: "sub-rp",
    symbol: "₎",
    insertText: "₎",
    label: "dolny )",
    description: "₎ — nawias dolny prawy",
    category: "scripts",
    aliases: ["indeks", "nawias", "subscript"],
    compat: "ti-sub-sup",
  },
  ...([
    ["ₐ", "a"], ["ₑ", "e"], ["ₕ", "h"], ["ᵢ", "i"], ["ⱼ", "j"],
    ["ₖ", "k"], ["ₗ", "l"], ["ₘ", "m"], ["ₙ", "n"], ["ₒ", "o"],
    ["ₚ", "p"], ["ᵣ", "r"], ["ₛ", "s"], ["ₜ", "t"], ["ᵤ", "u"],
    ["ᵥ", "v"], ["ₓ", "x"],
  ] as Array<[string, string]>).map(([ch, letter]): TiSymbolItem => ({
    id: `sub-letter-${letter}`,
    symbol: ch,
    insertText: ch,
    label: `dolne ${letter}`,
    description: `${ch} — indeks dolny ${letter}`,
    category: "scripts",
    aliases: ["indeks", "indeks dolny", "subscript", letter],
    compat: "ti-sub-sup",
  })),

  // ── 3. PIERWIASTKI I DZIAŁANIA ──────────────────────────────
  {
    id: "op-sqrt",
    symbol: "√",
    insertText: "√()",
    wrapBefore: "√(",
    wrapAfter: ")",
    label: "pierwiastek √",
    description: "√(…) — pierwiastek kwadratowy",
    category: "roots_ops",
    aliases: ["pierwiastek", "sqrt", "root", "kwadratowy"],
    compat: "native",
  },
  {
    id: "op-cbrt",
    symbol: "∛",
    insertText: "\\sqrt[3]{}",
    wrapBefore: "\\sqrt[3]{",
    wrapAfter: "}",
    label: "pierwiastek 3. st.",
    description: "∛ — pierwiastek sześcienny (Math Box)",
    category: "roots_ops",
    aliases: ["pierwiastek", "szescienny", "cbrt", "root", "3 stopnia"],
    compat: "mathbox",
    compatNote: "Zapis natywny TI-Nspire 0nroot w Math Box",
  },
  {
    id: "op-fourthrt",
    symbol: "∜",
    insertText: "\\sqrt[4]{}",
    wrapBefore: "\\sqrt[4]{",
    wrapAfter: "}",
    label: "pierwiastek 4. st.",
    description: "∜ — pierwiastek 4. stopnia (Math Box)",
    category: "roots_ops",
    aliases: ["pierwiastek", "czwartego stopnia", "root", "4 stopnia"],
    compat: "mathbox",
    compatNote: "Zapis natywny TI-Nspire 0nroot w Math Box",
  },
  {
    id: "op-frac",
    symbol: "a/b",
    insertText: "\\frac{}{}",
    wrapBefore: "\\frac{",
    wrapAfter: "}{}",
    label: "ułamek piętrowy",
    description: "\\frac{a}{b} — ułamek 2D (Math Box)",
    category: "roots_ops",
    aliases: ["ulamek", "frac", "fraction", "dzielenie", "pietrowy"],
    compat: "mathbox",
    compatNote: "Zapis natywny TI-Nspire 0fraction w Math Box",
  },
  {
    id: "op-abs",
    symbol: "|x|",
    insertText: "||",
    wrapBefore: "|",
    wrapAfter: "|",
    label: "wartość bezwzględna",
    description: "|…| — moduł / wartość bezwzględna",
    category: "roots_ops",
    aliases: ["abs", "modul", "wartosc bezwzgledna"],
    compat: "mathbox",
  },
  {
    id: "op-pm",
    symbol: "±",
    insertText: "±",
    label: "plus-minus",
    description: "± — plus lub minus",
    category: "roots_ops",
    aliases: ["plus minus", "pm", "tolerancja", "niepewnosc"],
    compat: "native",
  },
  {
    id: "op-cdot",
    symbol: "·",
    insertText: "·",
    label: "mnożenie (kropka)",
    description: "· — iloczyn / kropka",
    category: "roots_ops",
    aliases: ["mnozenie", "kropka", "cdot", "razy", "iloczyn"],
    compat: "native",
  },
  {
    id: "op-times",
    symbol: "×",
    insertText: "×",
    label: "mnożenie (krzyżyk)",
    description: "× — iloczyn wektorowy / razy",
    category: "roots_ops",
    aliases: ["mnozenie", "razy", "times", "wektorowy"],
    compat: "native",
  },
  {
    id: "op-div",
    symbol: "÷",
    insertText: "÷",
    label: "dzielenie",
    description: "÷ — znak dzielenia",
    category: "roots_ops",
    aliases: ["dzielenie", "div", "podzielic"],
    compat: "native",
  },
  {
    id: "op-approx",
    symbol: "≈",
    insertText: "≈",
    label: "w przybliżeniu",
    description: "≈ — w przybliżeniu równe",
    category: "roots_ops",
    aliases: ["przyblizenie", "approx", "okolo", "prawie"],
    compat: "native",
  },
  {
    id: "op-neq",
    symbol: "≠",
    insertText: "≠",
    label: "różne od",
    description: "≠ — nie jest równe",
    category: "roots_ops",
    aliases: ["rozne", "nie rowne", "neq", "not equal"],
    compat: "native",
  },
  {
    id: "op-leq",
    symbol: "≤",
    insertText: "≤",
    label: "mniejsze lub równe",
    description: "≤ — mniejsze bądź równe",
    category: "roots_ops",
    aliases: ["mniejsze", "leq", "le", "nierownosc"],
    compat: "native",
  },
  {
    id: "op-geq",
    symbol: "≥",
    insertText: "≥",
    label: "większe lub równe",
    description: "≥ — większe bądź równe",
    category: "roots_ops",
    aliases: ["wieksze", "geq", "ge", "nierownosc"],
    compat: "native",
  },
  {
    id: "op-infty",
    symbol: "∞",
    insertText: "∞",
    label: "nieskończoność",
    description: "∞ — nieskończoność",
    category: "roots_ops",
    aliases: ["nieskonczonosc", "infinity", "inf"],
    compat: "native",
  },
  {
    id: "op-int",
    symbol: "∫",
    insertText: "∫",
    label: "całka",
    description: "∫ — całka",
    category: "roots_ops",
    aliases: ["calka", "integral", "int"],
    compat: "native",
  },
  {
    id: "op-sum",
    symbol: "∑",
    insertText: "∑",
    label: "suma",
    description: "∑ — suma szeregu",
    category: "roots_ops",
    aliases: ["suma", "sum", "szereg"],
    compat: "native",
  },
  {
    id: "op-prod",
    symbol: "∏",
    insertText: "∏",
    label: "iloczyn",
    description: "∏ — iloczyn szeregu",
    category: "roots_ops",
    aliases: ["iloczyn", "prod", "product"],
    compat: "native",
  },
  {
    id: "op-arrow-r",
    symbol: "→",
    insertText: "→",
    label: "strzałka (dąży do)",
    description: "→ — dąży do / przypisanie",
    category: "roots_ops",
    aliases: ["strzalka", "dazy", "arrow", "to"],
    compat: "native",
  },
  {
    id: "op-implies",
    symbol: "⇒",
    insertText: "⇒",
    label: "wynikanie",
    description: "⇒ — wynika / implikacja",
    category: "roots_ops",
    aliases: ["wynika", "implikacja", "implies", "strzalka"],
    compat: "native",
  },
  {
    id: "op-iff",
    symbol: "⇔",
    insertText: "⇔",
    label: "równoważność",
    description: "⇔ — wtedy i tylko wtedy",
    category: "roots_ops",
    aliases: ["rownowaznosc", "wtw", "iff"],
    compat: "native",
  },
  {
    id: "op-deg",
    symbol: "°",
    insertText: "°",
    label: "stopień",
    description: "° — stopień (kąt / temp.)",
    category: "roots_ops",
    aliases: ["stopien", "stopnie", "degree", "deg", "kat"],
    compat: "native",
  },
  {
    id: "op-prime",
    symbol: "′",
    insertText: "′",
    label: "minuta kątowa / prim",
    description: "′ — minuta kątowa / prim",
    category: "roots_ops",
    aliases: ["prim", "minuta", "prime", "pochodna"],
    compat: "native",
  },
  {
    id: "op-dprime",
    symbol: "″",
    insertText: "″",
    label: "sekunda kątowa / bis",
    description: "″ — sekunda kątowa / bis",
    category: "roots_ops",
    aliases: ["bis", "sekunda", "double prime"],
    compat: "native",
  },
  {
    id: "op-in",
    symbol: "∈",
    insertText: "∈",
    label: "należy do",
    description: "∈ — element należy do zbioru",
    category: "roots_ops",
    aliases: ["nalezy", "element", "in", "zbior"],
    compat: "native",
  },
  {
    id: "op-notin",
    symbol: "∉",
    insertText: "∉",
    label: "nie należy do",
    description: "∉ — element nie należy do zbioru",
    category: "roots_ops",
    aliases: ["nie nalezy", "notin", "zbior"],
    compat: "native",
  },
  {
    id: "op-empty",
    symbol: "∅",
    insertText: "∅",
    label: "zbiór pusty",
    description: "∅ — zbiór pusty",
    category: "roots_ops",
    aliases: ["pusty", "empty", "zbior pusty"],
    compat: "native",
  },
  {
    id: "op-union",
    symbol: "∪",
    insertText: "∪",
    label: "suma zbiorów",
    description: "∪ — suma zbiorów",
    category: "roots_ops",
    aliases: ["suma zbiorow", "union"],
    compat: "native",
  },
  {
    id: "op-inter",
    symbol: "∩",
    insertText: "∩",
    label: "część wspólna",
    description: "∩ — przecięcie zbiorów",
    category: "roots_ops",
    aliases: ["czesc wspolna", "iloczyn zbiorow", "intersection"],
    compat: "native",
  },

  // ── 4. FIZYKA I ELEKTRONIKA ────────────────────────────────
  {
    id: "phy-ohm",
    symbol: "Ω",
    insertText: "Ω",
    label: "om (rezystancja)",
    description: "Ω — om (jednostka oporu)",
    category: "physics",
    aliases: ["ohm", "om", "omega", "rezystancja", "opor"],
    compat: "native",
  },
  {
    id: "phy-kohm",
    symbol: "kΩ",
    insertText: "kΩ",
    label: "kiloom",
    description: "kΩ — kiloom",
    category: "physics",
    aliases: ["kohm", "kiloom", "kiloomy", "rezystor"],
    compat: "native",
  },
  {
    id: "phy-mohm",
    symbol: "MΩ",
    insertText: "MΩ",
    label: "megaom",
    description: "MΩ — megaom",
    category: "physics",
    aliases: ["mohm", "megaom", "rezystor"],
    compat: "native",
  },
  {
    id: "phy-micro",
    symbol: "μ",
    insertText: "μ",
    label: "mikro (10⁻⁶)",
    description: "μ — przedrostek mikro",
    category: "physics",
    aliases: ["micro", "mikro", "mu", "mi", "uf", "ua", "um"],
    compat: "native",
  },
  {
    id: "phy-eps",
    symbol: "ε",
    insertText: "ε",
    label: "epsilon (SEM / przenikalność)",
    description: "ε — przenikalność / SEM",
    category: "physics",
    aliases: ["epsilon", "eps", "sem", "przenikalnosc"],
    compat: "native",
  },
  {
    id: "phy-eps0",
    symbol: "ε₀",
    insertText: "ε₀",
    label: "przenikalność próżni",
    description: "ε₀ — przenikalność elektryczna próżni",
    category: "physics",
    aliases: ["epsilon0", "eps0", "proznia", "elektryczna", "indeks"],
    compat: "ti-sub-sup",
  },
  {
    id: "phy-mu0",
    symbol: "μ₀",
    insertText: "μ₀",
    label: "przenikalność magnetyczna próżni",
    description: "μ₀ — przenikalność magnetyczna próżni",
    category: "physics",
    aliases: ["mu0", "mi0", "magnetyzm", "proznia", "indeks"],
    compat: "ti-sub-sup",
  },
  {
    id: "phy-phi",
    symbol: "φ",
    insertText: "φ",
    label: "fi (przesunięcie fazowe)",
    description: "φ — kąt fazowy / potencjał",
    category: "physics",
    aliases: ["phi", "fi", "faza", "cos fi", "potencjal"],
    compat: "native",
  },
  {
    id: "phy-flux",
    symbol: "Φ",
    insertText: "Φ",
    label: "strumień (Φ)",
    description: "Φ — strumień magnetyczny / świetlny",
    category: "physics",
    aliases: ["strumien", "flux", "fi", "weber"],
    compat: "native",
  },
  {
    id: "phy-delta",
    symbol: "Δ",
    insertText: "Δ",
    label: "przyrost (Δ)",
    description: "Δ — zmiana / przyrost wielkości",
    category: "physics",
    aliases: ["delta", "przyrost", "zmiana"],
    compat: "native",
  },
  {
    id: "phy-lambda",
    symbol: "λ",
    insertText: "λ",
    label: "długość fali (λ)",
    description: "λ — długość fali",
    category: "physics",
    aliases: ["lambda", "fala", "dlugosc fali"],
    compat: "native",
  },
  {
    id: "phy-rho",
    symbol: "ρ",
    insertText: "ρ",
    label: "opór właściwy / gęstość",
    description: "ρ — rezystywność / gęstość",
    category: "physics",
    aliases: ["rho", "ro", "rezystywnosc", "gestosc", "opor wlasciwy"],
    compat: "native",
  },
  {
    id: "phy-eta",
    symbol: "η",
    insertText: "η",
    label: "sprawność (η)",
    description: "η — sprawność układu",
    category: "physics",
    aliases: ["eta", "sprawnosc"],
    compat: "native",
  },
  {
    id: "phy-tau",
    symbol: "τ",
    insertText: "τ",
    label: "stała czasowa (τ)",
    description: "τ — stała czasowa RC/RL",
    category: "physics",
    aliases: ["tau", "stala czasowa", "rc", "rl"],
    compat: "native",
  },
  {
    id: "phy-angle",
    symbol: "∠",
    insertText: "∠",
    label: "kąt / faza zespolona",
    description: "∠ — kąt / zapis fazorowy",
    category: "physics",
    aliases: ["kat", "angle", "fazor", "zespolone"],
    compat: "native",
  },
  {
    id: "phy-parallel",
    symbol: "⫽",
    insertText: "⫽",
    label: "równoległe (TI)",
    description: "⫽ — połączenie równoległe (znak TI-Nspire)",
    category: "physics",
    aliases: ["rownolegle", "parallel", "rezystory"],
    compat: "native",
    compatNote: "Oficjalny znak równoległości w czcionce TI-Nspire (zamiast nieobecnego ∥)",
  },
  {
    id: "phy-degc",
    symbol: "°C",
    insertText: "°C",
    label: "stopnie Celsjusza",
    description: "°C — temperatura w stopniach Celsjusza",
    category: "physics",
    aliases: ["celsjusz", "temperatura", "stopnie", "celsius"],
    compat: "native",
  },
  {
    id: "phy-angstrom",
    symbol: "Å",
    insertText: "Å",
    label: "angstrem (10⁻¹⁰ m)",
    description: "Å — angstrem",
    category: "physics",
    aliases: ["angstrem", "angstrom", "dlugosc"],
    compat: "native",
  },
];

export function normalizeSearchQuery(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .trim();
}

function scoreSymbolMatch(item: TiSymbolItem, rawQuery: string, normQuery: string): number {
  const fields = [item.symbol, item.label, ...item.aliases, item.description];
  const rawLower = rawQuery.trim().toLowerCase();
  const normFields = fields.map(normalizeSearchQuery);
  const fullHaystack = normFields.join(" ");
  if (!fullHaystack.includes(normQuery)) return -1;

  let score = 0;

  // Exact matches on symbol, label, or alias
  if (normFields[0] === normQuery || normFields[1] === normQuery) score += 200;
  if (item.aliases.some((a) => normalizeSearchQuery(a) === normQuery)) score += 160;

  // Word-start prefix match on label or aliases (e.g. "ul" matches "ulamek" before "pulsacja")
  const primaryWords = [normFields[1], ...item.aliases.map(normalizeSearchQuery)]
    .join(" ")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (normFields[1].startsWith(normQuery)) score += 120;
  if (primaryWords.some((w) => w.startsWith(normQuery))) score += 90;

  // Preserve exact Polish character bonus (e.g. searching "uł" boosts "ułamek" / "moduł")
  if (rawLower !== normQuery) {
    const rawHaystack = fields.join(" ").toLowerCase();
    if (rawHaystack.includes(rawLower)) score += 80;
    const rawWords = [item.label.toLowerCase(), ...item.aliases.map((a) => a.toLowerCase())]
      .join(" ")
      .split(/\s+/);
    if (rawWords.some((w) => w.startsWith(rawLower))) score += 60;
  }

  // Word-start in description is still better than mid-word substring
  const descWords = normFields[normFields.length - 1].split(/[^a-z0-9]+/).filter(Boolean);
  if (descWords.some((w) => w.startsWith(normQuery))) score += 30;

  return score > 0 ? score : 1;
}

export function searchTiSymbols(query: string, category?: SymbolCategoryId | "all"): TiSymbolItem[] {
  const norm = normalizeSearchQuery(query);
  const filtered = TI_SYMBOLS.filter((item) => !category || category === "all" || item.category === category);
  if (!norm) return filtered;

  return filtered
    .map((item, idx) => ({ item, idx, score: scoreSymbolMatch(item, query, norm) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((entry) => entry.item);
}

export interface EditorInsertOutcome {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

function convertStringByMap(text: string, map: Record<string, string>): string | null {
  let out = "";
  for (const ch of text) {
    if (map[ch]) {
      out += map[ch];
    } else if (Object.values(map).includes(ch)) {
      out += ch;
    } else {
      return null;
    }
  }
  return out;
}

/**
 * Inserts or applies a symbol/operator at the exact editor selection and returns the new text & caret position.
 */
export function applySymbolToEditorText(
  value: string,
  selStart: number,
  selEnd: number,
  item: TiSymbolItem
): EditorInsertOutcome {
  const start = Math.max(0, Math.min(selStart, value.length));
  const end = Math.max(start, Math.min(selEnd, value.length));
  const before = value.slice(0, start);
  const selected = value.slice(start, end);
  const after = value.slice(end);

  // Script conversion mode (sub/sup)
  if (item.scriptAction) {
    if (selected.length > 0) {
      const charMap = item.scriptAction === "sub" ? ASCII_TO_SUBSCRIPT : ASCII_TO_SUPERSCRIPT;
      const converted = convertStringByMap(selected, charMap);
      const inserted = converted ?? `${item.wrapBefore}${selected}${item.wrapAfter}`;
      const caret = start + inserted.length;
      return { value: before + inserted + after, selectionStart: caret, selectionEnd: caret };
    }
    const inserted = `${item.wrapBefore}${item.wrapAfter}`;
    const caret = start + (item.wrapBefore?.length ?? 0);
    return { value: before + inserted + after, selectionStart: caret, selectionEnd: caret };
  }

  // Wrapper template (e.g., √(...), \sqrt[3]{...}, \frac{...}{}, |...|)
  if (item.wrapBefore !== undefined && item.wrapAfter !== undefined) {
    if (selected.length > 0) {
      const inserted = `${item.wrapBefore}${selected}${item.wrapAfter}`;
      // For \frac{sel}{}, place cursor inside denominator braces
      const caret =
        item.id === "op-frac"
          ? start + item.wrapBefore.length + selected.length + 2
          : start + inserted.length;
      return { value: before + inserted + after, selectionStart: caret, selectionEnd: caret };
    }
    const inserted = `${item.wrapBefore}${item.wrapAfter}`;
    const caret = start + item.wrapBefore.length;
    return { value: before + inserted + after, selectionStart: caret, selectionEnd: caret };
  }

  // Plain symbol insertion at exact caret
  const caret = start + item.insertText.length;
  return {
    value: before + item.insertText + after,
    selectionStart: caret,
    selectionEnd: caret,
  };
}
