import {
  ensureSlotNodes,
  parseMathExpression,
  serializeMathExpression,
  type MathNode,
} from "../core/math-ast";
import { applySymbolToEditorText, type TiSymbolItem } from "../core/symbols";

export interface SlotPathStep {
  nodeIndex: number;
  branch: "num" | "den" | "deg" | "body";
}

export interface SlotLocation {
  lineIdx: number;
  path: SlotPathStep[];
  tokenIdx: number;
}

export interface VisualEditorChangeDetail {
  text: string;
}

/**
 * Normalizes a MathNode array so every widget always has editable text nodes before and after it.
 */
export function normalizeSlotArray(nodes: MathNode[]): MathNode[] {
  const merged: MathNode[] = [];
  for (const n of nodes) {
    if (n.kind === "text") {
      const prev = merged[merged.length - 1];
      if (prev && prev.kind === "text") {
        prev.text += n.text;
      } else {
        merged.push({ kind: "text", text: n.text });
      }
    } else {
      if (merged.length === 0 || merged[merged.length - 1].kind !== "text") {
        merged.push({ kind: "text", text: "" });
      }
      merged.push(n);
    }
  }
  if (merged.length === 0 || merged[merged.length - 1].kind !== "text") {
    merged.push({ kind: "text", text: "" });
  }
  return merged;
}

function normalizeAstTree(lines: MathNode[][]): MathNode[][] {
  if (lines.length === 0) return [[{ kind: "text", text: "" }]];
  const normalizeNodes = (arr: MathNode[]): MathNode[] => {
    const mapped = arr.map((n): MathNode => {
      if (n.kind === "frac") {
        return { kind: "frac", num: normalizeNodes(n.num), den: normalizeNodes(n.den) };
      }
      if (n.kind === "root") {
        return {
          kind: "root",
          // Every root keeps a degree slot so it can be typed like on the calculator.
          deg: normalizeNodes(n.deg ?? [{ kind: "text", text: "" }]),
          body: normalizeNodes(n.body),
        };
      }
      if (n.kind === "abs") {
        return { kind: "abs", body: normalizeNodes(n.body) };
      }
      if (n.kind === "script") {
        return { ...n, body: normalizeNodes(n.body) };
      }
      return n;
    });
    return normalizeSlotArray(mapped);
  };
  return lines.map((line) => normalizeNodes(line));
}

export function parseDocumentToAst(text: string): MathNode[][] {
  const rawLines = text.split("\n");
  const lines = rawLines.map((line) =>
    parseMathExpression(line, {
      parseUnicodeScripts: true,
      parsePipeAbs: true,
    })
  );
  return normalizeAstTree(lines);
}

export function serializeAstToDocument(lines: MathNode[][]): string {
  return lines.map((line) => serializeMathExpression(line)).join("\n");
}

function renderStaticNode(node: MathNode): Node {
  switch (node.kind) {
    case "text":
      return document.createTextNode(node.text);
    case "frac": {
      const wrap = document.createElement("span");
      wrap.className = "ti2d-frac";
      const num = document.createElement("span");
      num.className = "ti2d-frac-num";
      for (const child of node.num) num.append(renderStaticNode(child));
      const bar = document.createElement("span");
      bar.className = "ti2d-frac-bar";
      const den = document.createElement("span");
      den.className = "ti2d-frac-den";
      for (const child of node.den) den.append(renderStaticNode(child));
      wrap.append(num, bar, den);
      return wrap;
    }
    case "root": {
      const wrap = document.createElement("span");
      wrap.className = "ti2d-root";
      if (node.deg) {
        const deg = document.createElement("sup");
        deg.className = "ti2d-root-deg";
        for (const child of node.deg) deg.append(renderStaticNode(child));
        wrap.append(deg);
      }
      const rad = document.createElement("span");
      rad.className = "ti2d-root-sign";
      rad.textContent = "√";
      const body = document.createElement("span");
      body.className = "ti2d-root-body";
      for (const child of node.body) body.append(renderStaticNode(child));
      wrap.append(rad, body);
      return wrap;
    }
    case "abs": {
      const wrap = document.createElement("span");
      wrap.className = "ti2d-abs";
      const lbar = document.createElement("span");
      lbar.className = "ti2d-abs-bar";
      lbar.textContent = "|";
      const body = document.createElement("span");
      body.className = "ti2d-abs-body";
      for (const child of node.body) body.append(renderStaticNode(child));
      const rbar = document.createElement("span");
      rbar.className = "ti2d-abs-bar";
      rbar.textContent = "|";
      wrap.append(lbar, body, rbar);
      return wrap;
    }
    case "script": {
      const el = document.createElement(node.script === "sup" ? "sup" : "sub");
      el.className = node.script === "sup" ? "ti2d-sup" : "ti2d-sub";
      for (const child of node.body) el.append(renderStaticNode(child));
      return el;
    }
  }
}

/**
 * Renders a math expression as real 2D HTML calculator blocks inside the TI-Nspire preview screen.
 */
export function renderMathFormulaToContainer(rawFormula: string, container: HTMLElement): void {
  const nodes = parseMathExpression(rawFormula, {
    parseUnicodeScripts: true,
    parsePipeAbs: true,
  });
  for (const node of nodes) {
    container.append(renderStaticNode(node));
  }
}

type InputElement = HTMLInputElement | HTMLTextAreaElement;

interface RegisteredInput {
  el: InputElement;
  loc: SlotLocation;
}

const MAX_VISUAL_LINES = 350;

export interface VisualMathEditorOptions {
  host: HTMLElement;
  toolbarHost?: HTMLElement;
  rawTextarea: HTMLTextAreaElement;
  placeholder?: string;
  onChange: (newText: string) => void;
  onRequestSymbol?: (symbolId: string) => void;
}

/**
 * Interactive calculator-style WYSIWYG math & notes editor with editable 2D slots
 * (fractions with top/bottom boxes, roots, powers, subscripts, absolute value) and mobile quick-nav.
 */
export class VisualMathEditor {
  private readonly host: HTMLElement;
  private readonly toolbarHost?: HTMLElement;
  private readonly rawTextarea: HTMLTextAreaElement;
  private readonly onChange: (text: string) => void;
  private readonly onRequestSymbol?: (symbolId: string) => void;
  private readonly surface: HTMLDivElement;
  private readonly measureSpan: HTMLSpanElement;

  private mode: "visual" | "raw" = "visual";
  private lines: MathNode[][] = [[{ kind: "text", text: "" }]];
  private inputs: RegisteredInput[] = [];
  private activeLoc: SlotLocation = { lineIdx: 0, path: [], tokenIdx: 0 };
  private selStart = 0;
  private selEnd = 0;
  private rawSelStart = 0;
  private rawSelEnd = 0;
  private navUpBtn?: HTMLButtonElement;
  private navDownBtn?: HTMLButtonElement;
  private navExitBtn?: HTMLButtonElement;
  private supBtn?: HTMLButtonElement;
  private subBtn?: HTMLButtonElement;

  constructor(opts: VisualMathEditorOptions) {
    this.host = opts.host;
    this.toolbarHost = opts.toolbarHost;
    this.rawTextarea = opts.rawTextarea;
    this.onChange = opts.onChange;
    this.onRequestSymbol = opts.onRequestSymbol;

    this.surface = document.createElement("div");
    this.surface.className = "ve-surface";
    this.surface.setAttribute("role", "textbox");
    this.surface.setAttribute("aria-multiline", "true");
    this.surface.setAttribute("aria-label", opts.placeholder || "Edytor notatek i wzorów 2D");

    this.measureSpan = document.createElement("span");
    this.measureSpan.className = "ve-measure";
    this.measureSpan.setAttribute("aria-hidden", "true");

    this.host.innerHTML = "";
    this.host.append(this.surface, this.measureSpan);

    this.surface.addEventListener("mousedown", (ev) => {
      if (ev.target === this.surface) {
        ev.preventDefault();
        const lastLine = this.lines.length - 1;
        const lastToken = Math.max(0, this.lines[lastLine].length - 1);
        const target = this.findInput({ lineIdx: lastLine, path: [], tokenIdx: lastToken });
        if (target) {
          target.el.focus();
          const end = target.el.value.length;
          target.el.setSelectionRange(end, end);
        }
      }
    });

    this.bindRawListeners();
    this.bindSelectionChangeListener();
    this.renderToolbar();
    this.setValue(this.rawTextarea.value);
  }

  private bindSelectionChangeListener(): void {
    document.addEventListener("selectionchange", () => {
      const activeEl = document.activeElement;
      if (this.mode === "raw") {
        if (activeEl === this.rawTextarea) {
          this.rawSelStart = this.rawTextarea.selectionStart ?? this.rawTextarea.value.length;
          this.rawSelEnd = this.rawTextarea.selectionEnd ?? this.rawTextarea.value.length;
        }
        return;
      }
      const reg = this.inputs.find((entry) => entry.el === activeEl);
      if (reg) {
        this.activeLoc = reg.loc;
        this.selStart = reg.el.selectionStart ?? reg.el.value.length;
        this.selEnd = reg.el.selectionEnd ?? reg.el.value.length;
        this.updateNavButtonStates();
      }
    });
  }

  private bindRawListeners(): void {
    const syncRawCaret = () => {
      this.rawSelStart = this.rawTextarea.selectionStart ?? this.rawTextarea.value.length;
      this.rawSelEnd = this.rawTextarea.selectionEnd ?? this.rawTextarea.value.length;
    };
    this.rawTextarea.addEventListener("focus", syncRawCaret);
    this.rawTextarea.addEventListener("keyup", syncRawCaret);
    this.rawTextarea.addEventListener("mouseup", syncRawCaret);
    this.rawTextarea.addEventListener("select", syncRawCaret);
    this.rawTextarea.addEventListener("input", () => {
      syncRawCaret();
      if (this.mode === "raw") {
        this.onChange(this.rawTextarea.value);
      }
    });
  }

  public getMode(): "visual" | "raw" {
    return this.mode;
  }

  public setMode(nextMode: "visual" | "raw"): void {
    if (this.mode === nextMode) return;
    if (nextMode === "visual") {
      const lineCount = this.rawTextarea.value.split("\n").length;
      if (lineCount > MAX_VISUAL_LINES) {
        this.mode = "raw";
        this.updateModeVisibility();
        return;
      }
      this.mode = "visual";
      this.lines = parseDocumentToAst(this.rawTextarea.value);
      this.activeLoc = { lineIdx: 0, path: [], tokenIdx: 0 };
      this.renderSurface();
    } else {
      this.syncTextFromAst(false);
      this.mode = "raw";
    }
    this.updateModeVisibility();
  }

  private updateModeVisibility(): void {
    const isVisual = this.mode === "visual";
    this.host.classList.toggle("hidden", !isVisual);
    this.rawTextarea.classList.toggle("hidden", isVisual);
    if (this.toolbarHost) {
      this.toolbarHost.classList.toggle("hidden", !isVisual);
    }
    this.updateNavButtonStates();
  }

  public getValue(): string {
    if (this.mode === "visual") {
      return serializeAstToDocument(this.lines);
    }
    return this.rawTextarea.value;
  }

  public setValue(text: string): void {
    this.rawTextarea.value = text;
    this.rawSelStart = text.length;
    this.rawSelEnd = text.length;
    const lineCount = text.split("\n").length;
    if (lineCount > MAX_VISUAL_LINES) {
      this.mode = "raw";
      this.updateModeVisibility();
      return;
    }
    this.lines = parseDocumentToAst(text);
    const lastLine = this.lines.length - 1;
    const lastTok = Math.max(0, this.lines[lastLine].length - 1);
    const lastNode = this.lines[lastLine][lastTok];
    const lastLen = lastNode?.kind === "text" ? lastNode.text.length : 0;
    this.activeLoc = { lineIdx: lastLine, path: [], tokenIdx: lastTok };
    this.selStart = lastLen;
    this.selEnd = lastLen;
    if (this.mode === "visual") {
      this.renderSurface();
    }
    this.updateModeVisibility();
  }

  public focus(): void {
    if (this.mode === "raw") {
      this.rawTextarea.focus();
      this.rawTextarea.setSelectionRange(this.rawSelStart, this.rawSelEnd);
      return;
    }
    const target = this.findInput(this.activeLoc) || this.inputs[this.inputs.length - 1];
    if (target) {
      target.el.focus();
      const s = Math.min(this.selStart, target.el.value.length);
      const e = Math.min(this.selEnd, target.el.value.length);
      target.el.setSelectionRange(s, e);
    }
  }

  public isFocused(): boolean {
    if (this.mode === "raw") return document.activeElement === this.rawTextarea;
    return this.host.contains(document.activeElement);
  }

  private renderToolbar(): void {
    if (!this.toolbarHost) return;
    this.toolbarHost.innerHTML = "";
    type ToolItem = {
      label: string;
      title: string;
      actionName: string;
      action: () => void;
      ref?: "up" | "down" | "exit" | "sup" | "sub";
    };
    const groups: Array<{ label: string; items: ToolItem[] }> = [
      {
        label: "Wstaw",
        items: [
          { label: "a/b", title: "Ułamek z polem góra i dół", actionName: "frac", action: () => this.triggerSymbol("op-frac") },
          { label: "√", title: "Pierwiastek — stopień wpisz w pole nad znakiem", actionName: "root", action: () => this.triggerSymbol("op-sqrt") },
          { label: "xⁿ", title: "Potęga (przełącznik indeksu górnego)", actionName: "sup", action: () => this.triggerSymbol("scr-action-sup"), ref: "sup" },
          { label: "xₙ", title: "Indeks dolny (przełącznik)", actionName: "sub", action: () => this.triggerSymbol("scr-action-sub"), ref: "sub" },
        ],
      },
      {
        label: "Ruch",
        items: [
          { label: "↑", title: "Przejdź do licznika / góry", actionName: "up", action: () => this.jumpVertical("up"), ref: "up" },
          { label: "↓", title: "Przejdź do mianownika / dołu", actionName: "down", action: () => this.jumpVertical("down"), ref: "down" },
          { label: "→", title: "Wyjdź za bieżący blok wzoru", actionName: "exit", action: () => this.exitCurrentWidget(), ref: "exit" },
          { label: "↵", title: "Nowy wiersz poniżej", actionName: "line", action: () => this.insertLineBreakAtActive() },
        ],
      },
    ];

    for (const group of groups) {
      const groupEl = document.createElement("div");
      groupEl.className = "ve-tool-group";
      groupEl.setAttribute("role", "group");
      groupEl.setAttribute("aria-label", group.label);
      for (const item of group.items) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ve-tool-btn";
        btn.textContent = item.label;
        btn.title = item.title;
        btn.dataset.action = item.actionName;
        btn.onmousedown = (ev) => ev.preventDefault();
        btn.onclick = () => item.action();
        if (item.ref === "up") this.navUpBtn = btn;
        if (item.ref === "down") this.navDownBtn = btn;
        if (item.ref === "exit") this.navExitBtn = btn;
        if (item.ref === "sup") {
          this.supBtn = btn;
          btn.setAttribute("aria-pressed", "false");
        }
        if (item.ref === "sub") {
          this.subBtn = btn;
          btn.setAttribute("aria-pressed", "false");
        }
        groupEl.append(btn);
      }
      this.toolbarHost.append(groupEl);
    }
    this.updateNavButtonStates();
  }

  private triggerSymbol(symbolId: string): void {
    if (this.onRequestSymbol) {
      this.onRequestSymbol(symbolId);
      return;
    }
    if (symbolId === "op-frac") {
      this.applySymbol({
        id: "op-frac",
        symbol: "a/b",
        insertText: "\\frac{}{}",
        label: "ułamek",
        description: "ułamek",
        category: "roots_ops",
        aliases: [],
        compat: "mathbox",
        wrapBefore: "\\frac{",
        wrapAfter: "}{}",
      });
    }
  }

  private updateNavButtonStates(): void {
    const insidePath = this.activeLoc.path.length > 0;
    const topStep = insidePath ? this.activeLoc.path[this.activeLoc.path.length - 1] : null;
    if (this.navUpBtn) this.navUpBtn.disabled = !insidePath || topStep?.branch !== "den";
    if (this.navDownBtn) this.navDownBtn.disabled = !insidePath || topStep?.branch !== "num";
    if (this.navExitBtn) this.navExitBtn.disabled = !insidePath;
    const script = this.getActiveScriptKind();
    if (this.supBtn) {
      this.supBtn.classList.toggle("is-active", script === "sup");
      this.supBtn.setAttribute("aria-pressed", String(script === "sup"));
    }
    if (this.subBtn) {
      this.subBtn.classList.toggle("is-active", script === "sub");
      this.subBtn.setAttribute("aria-pressed", String(script === "sub"));
    }
  }

  private getActiveScriptKind(): "sub" | "sup" | null {
    const step = this.activeLoc.path[this.activeLoc.path.length - 1];
    if (!step) return null;
    const parent = this.getSlotArray(this.activeLoc.lineIdx, this.activeLoc.path.slice(0, -1));
    const node = parent?.[step.nodeIndex];
    return node?.kind === "script" ? node.script : null;
  }

  private locEquals(a: SlotLocation, b: SlotLocation): boolean {
    if (a.lineIdx !== b.lineIdx || a.tokenIdx !== b.tokenIdx || a.path.length !== b.path.length) {
      return false;
    }
    return a.path.every(
      (step, i) => step.nodeIndex === b.path[i].nodeIndex && step.branch === b.path[i].branch
    );
  }

  private findInput(loc: SlotLocation): RegisteredInput | undefined {
    return this.inputs.find((entry) => this.locEquals(entry.loc, loc));
  }

  private getSlotArray(lineIdx: number, path: SlotPathStep[]): MathNode[] | null {
    let arr: MathNode[] | undefined = this.lines[lineIdx];
    if (!arr) return null;
    for (const step of path) {
      const node: MathNode | undefined = arr[step.nodeIndex];
      if (!node || node.kind === "text") return null;
      if (step.branch === "num" && node.kind === "frac") arr = node.num;
      else if (step.branch === "den" && node.kind === "frac") arr = node.den;
      else if (step.branch === "deg" && node.kind === "root") arr = node.deg;
      else if (step.branch === "body" && (node.kind === "root" || node.kind === "abs" || node.kind === "script")) {
        arr = node.body;
      } else {
        return null;
      }
      if (!arr) return null;
    }
    return arr;
  }

  private syncTextFromAst(emitChange: boolean): void {
    const serialized = serializeAstToDocument(this.lines);
    this.rawTextarea.value = serialized;
    if (emitChange) {
      this.onChange(serialized);
    }
  }

  private sizeInputElement(el: InputElement, isWrappedRootText: boolean, compact = false): void {
    const val = el.value;
    if (compact) {
      this.measureSpan.textContent = val || "";
      const measured = this.measureSpan.getBoundingClientRect().width;
      const size = measured > 0 ? Math.ceil(measured) + 4 : val ? val.length * 9 : 8;
      el.style.width = `${Math.max(val ? 12 : 8, size)}px`;
      el.classList.toggle("is-empty", val.length === 0);
      return;
    }
    if (isWrappedRootText && el instanceof HTMLTextAreaElement) {
      const shouldWrap = val.length > 26 || val.includes(" ") && val.length > 20;
      if (shouldWrap) {
        el.classList.add("is-multiline");
        el.style.width = "100%";
        el.style.height = "auto";
        if (el.scrollHeight > 0) {
          el.style.height = `${Math.max(28, el.scrollHeight)}px`;
        }
        return;
      }
      el.classList.remove("is-multiline");
      el.style.height = "28px";
    }

    this.measureSpan.textContent = val || "";
    const measured = this.measureSpan.getBoundingClientRect().width;
    if (measured > 0) {
      // Empty separators between widgets stay narrow so scripts sit next to their base.
      el.style.width = `${Math.max(val ? 16 : 8, Math.ceil(measured) + 12)}px`;
    } else {
      const approxCh = Math.max(val ? val.length + 1 : 1, 1);
      el.style.width = `${approxCh}ch`;
    }
    el.classList.toggle("is-empty", val.length === 0);
  }

  private renderSlotNodes(
    nodes: MathNode[],
    lineIdx: number,
    path: SlotPathStep[],
    allowWrapText: boolean,
    compact = false
  ): DocumentFragment {
    const frag = document.createDocumentFragment();
    const isLinePlaceholderOnly = path.length === 0 && nodes.length === 1;

    nodes.forEach((node, tokenIdx) => {
      if (node.kind === "text") {
        const useTextarea = allowWrapText && path.length === 0;
        const input: InputElement = useTextarea
          ? document.createElement("textarea")
          : document.createElement("input");
        if (input instanceof HTMLTextAreaElement) {
          input.rows = 1;
          input.className = "ve-input ve-line-input";
        } else {
          input.type = "text";
          input.className = compact
            ? "ve-input ve-slot-input ve-compact"
            : "ve-input ve-slot-input";
        }
        input.setAttribute("enterkeyhint", "enter");
        input.setAttribute("autocomplete", "off");
        input.setAttribute("autocapitalize", "off");
        input.spellcheck = false;
        input.value = node.text;

        if (isLinePlaceholderOnly && lineIdx === 0 && this.lines.length === 1 && !node.text) {
          input.placeholder = "Wpisz tekst albo kliknij a/b, √, xⁿ…";
        } else if (path[path.length - 1]?.branch === "deg") {
          input.placeholder = "n";
        } else if (path.length > 0) {
          input.placeholder = "□";
        }

        const loc: SlotLocation = { lineIdx, path: [...path], tokenIdx };
        this.inputs.push({ el: input, loc });
        this.sizeInputElement(input, useTextarea, compact);

        const syncCaret = () => {
          this.activeLoc = loc;
          this.selStart = input.selectionStart ?? input.value.length;
          this.selEnd = input.selectionEnd ?? input.value.length;
          this.updateNavButtonStates();
        };

        input.addEventListener("focus", syncCaret);
        input.addEventListener("click", syncCaret);
        input.addEventListener("keyup", syncCaret);
        input.addEventListener("select", syncCaret);
        input.addEventListener("input", () => {
          node.text = input.value;
          // Handle pasted multi-line or LaTeX text cleanly
          if (node.text.includes("\n")) {
            this.syncTextFromAst(false);
            this.lines = parseDocumentToAst(this.rawTextarea.value);
            this.renderSurface();
            this.syncTextFromAst(true);
            return;
          }
          this.sizeInputElement(input, useTextarea, compact);
          syncCaret();
          this.syncTextFromAst(true);
        });
        input.addEventListener("keydown", (ev) => this.handleInputKeydown(ev as KeyboardEvent, loc, input));

        frag.append(input);
        return;
      }

      if (node.kind === "frac") {
        const wrap = document.createElement("span");
        wrap.className = "ve-frac";
        wrap.setAttribute("role", "group");
        wrap.setAttribute("aria-label", "Ułamek");

        const numWrap = document.createElement("span");
        numWrap.className = "ve-frac-slot ve-frac-num";
        numWrap.append(
          this.renderSlotNodes(node.num, lineIdx, [...path, { nodeIndex: tokenIdx, branch: "num" }], false, compact)
        );

        const bar = document.createElement("span");
        bar.className = "ve-frac-bar";

        const denWrap = document.createElement("span");
        denWrap.className = "ve-frac-slot ve-frac-den";
        denWrap.append(
          this.renderSlotNodes(node.den, lineIdx, [...path, { nodeIndex: tokenIdx, branch: "den" }], false, compact)
        );

        wrap.append(numWrap, bar, denWrap);
        frag.append(wrap);
        return;
      }

      if (node.kind === "root") {
        const wrap = document.createElement("span");
        wrap.className = "ve-root";
        wrap.setAttribute("role", "group");
        wrap.setAttribute("aria-label", "Pierwiastek");

        const degWrap = document.createElement("span");
        degWrap.className = "ve-root-deg";
        degWrap.append(
          this.renderSlotNodes(node.deg ?? [], lineIdx, [...path, { nodeIndex: tokenIdx, branch: "deg" }], false, true)
        );
        wrap.append(degWrap);

        const sign = document.createElement("span");
        sign.className = "ve-root-sign";
        sign.textContent = "√";

        const bodyWrap = document.createElement("span");
        bodyWrap.className = "ve-root-body";
        bodyWrap.append(
          this.renderSlotNodes(node.body, lineIdx, [...path, { nodeIndex: tokenIdx, branch: "body" }], false, compact)
        );

        wrap.append(sign, bodyWrap);
        frag.append(wrap);
        return;
      }

      if (node.kind === "abs") {
        const wrap = document.createElement("span");
        wrap.className = "ve-abs";
        const lbar = document.createElement("span");
        lbar.className = "ve-abs-bar";
        lbar.textContent = "|";
        const bodyWrap = document.createElement("span");
        bodyWrap.className = "ve-abs-body";
        bodyWrap.append(
          this.renderSlotNodes(node.body, lineIdx, [...path, { nodeIndex: tokenIdx, branch: "body" }], false, compact)
        );
        const rbar = document.createElement("span");
        rbar.className = "ve-abs-bar";
        rbar.textContent = "|";
        wrap.append(lbar, bodyWrap, rbar);
        frag.append(wrap);
        return;
      }

      if (node.kind === "script") {
        const wrap = document.createElement("span");
        wrap.className = node.script === "sup" ? "ve-script ve-sup" : "ve-script ve-sub";
        wrap.append(
          this.renderSlotNodes(node.body, lineIdx, [...path, { nodeIndex: tokenIdx, branch: "body" }], false, true)
        );
        frag.append(wrap);
      }
    });

    return frag;
  }

  private renderSurface(): void {
    this.inputs = [];
    this.surface.innerHTML = "";
    const frag = document.createDocumentFragment();

    this.lines.forEach((lineNodes, lineIdx) => {
      const row = document.createElement("div");
      row.className = "ve-line";
      row.dataset.line = String(lineIdx);
      row.append(this.renderSlotNodes(lineNodes, lineIdx, [], true));
      row.addEventListener("mousedown", (ev) => {
        if (ev.target === row) {
          ev.preventDefault();
          const lastTok = Math.max(0, lineNodes.length - 1);
          const reg = this.findInput({ lineIdx, path: [], tokenIdx: lastTok });
          if (reg) {
            reg.el.focus();
            const len = reg.el.value.length;
            reg.el.setSelectionRange(len, len);
          }
        }
      });
      frag.append(row);
    });

    this.surface.append(frag);
    this.updateNavButtonStates();
  }

  private focusLocation(loc: SlotLocation, caretPos?: number): void {
    const target = this.findInput(loc);
    if (!target) return;
    this.activeLoc = loc;
    const pos = caretPos === undefined ? target.el.value.length : Math.max(0, Math.min(caretPos, target.el.value.length));
    this.selStart = pos;
    this.selEnd = pos;
    target.el.focus();
    target.el.setSelectionRange(pos, pos);
    this.updateNavButtonStates();
  }

  private isSlotEffectivelyEmpty(nodes: MathNode[]): boolean {
    return nodes.every((n) => n.kind === "text" && n.text.length === 0);
  }

  private isWidgetEmpty(node: MathNode): boolean {
    if (node.kind === "text") return node.text.length === 0;
    if (node.kind === "frac") return this.isSlotEffectivelyEmpty(node.num) && this.isSlotEffectivelyEmpty(node.den);
    if (node.kind === "root") return this.isSlotEffectivelyEmpty(node.body);
    return this.isSlotEffectivelyEmpty(node.body);
  }

  public jumpVertical(dir: "up" | "down"): boolean {
    if (this.mode !== "visual" || this.activeLoc.path.length === 0) return false;
    const lastStep = this.activeLoc.path[this.activeLoc.path.length - 1];
    const nextBranch = dir === "down" && lastStep.branch === "num"
      ? "den"
      : dir === "up" && lastStep.branch === "den"
        ? "num"
        : null;
    if (!nextBranch) return false;
    const nextPath = [
      ...this.activeLoc.path.slice(0, -1),
      { nodeIndex: lastStep.nodeIndex, branch: nextBranch },
    ] satisfies SlotPathStep[];
    this.focusLocation({ lineIdx: this.activeLoc.lineIdx, path: nextPath, tokenIdx: 0 }, 0);
    return true;
  }

  public exitCurrentWidget(): boolean {
    if (this.mode !== "visual" || this.activeLoc.path.length === 0) return false;
    const step = this.activeLoc.path[this.activeLoc.path.length - 1];
    const parentPath = this.activeLoc.path.slice(0, -1);
    this.focusLocation({ lineIdx: this.activeLoc.lineIdx, path: parentPath, tokenIdx: step.nodeIndex + 1 }, 0);
    return true;
  }

  public insertLineBreakAtActive(): void {
    if (this.mode !== "visual") return;
    if (this.activeLoc.path.length > 0) {
      // Split at top-level after the root widget containing active cursor
      const rootWidgetIdx = this.activeLoc.path[0].nodeIndex;
      const rootLine = this.lines[this.activeLoc.lineIdx];
      const beforeNodes = normalizeSlotArray(rootLine.slice(0, rootWidgetIdx + 1));
      const afterNodes = normalizeSlotArray(rootLine.slice(rootWidgetIdx + 1));
      this.lines.splice(this.activeLoc.lineIdx, 1, beforeNodes, afterNodes);
      this.renderSurface();
      this.syncTextFromAst(true);
      this.focusLocation({ lineIdx: this.activeLoc.lineIdx + 1, path: [], tokenIdx: 0 }, 0);
      return;
    }

    const lineIdx = this.activeLoc.lineIdx;
    const tokenIdx = this.activeLoc.tokenIdx;
    const lineNodes = this.lines[lineIdx];
    const tok = lineNodes[tokenIdx];
    const text = tok?.kind === "text" ? tok.text : "";
    const leftText = text.slice(0, this.selStart);
    const rightText = text.slice(this.selEnd);

    const beforeNodes = normalizeSlotArray([
      ...lineNodes.slice(0, tokenIdx),
      { kind: "text", text: leftText },
    ]);
    const afterNodes = normalizeSlotArray([
      { kind: "text", text: rightText },
      ...lineNodes.slice(tokenIdx + 1),
    ]);

    this.lines.splice(lineIdx, 1, beforeNodes, afterNodes);
    this.renderSurface();
    this.syncTextFromAst(true);
    this.focusLocation({ lineIdx: lineIdx + 1, path: [], tokenIdx: 0 }, 0);
  }

  private handleInputKeydown(ev: KeyboardEvent, loc: SlotLocation, input: InputElement): void {
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;

    if (ev.key === "ArrowDown") {
      if (this.jumpVertical("down")) {
        ev.preventDefault();
      }
      return;
    }

    if (ev.key === "ArrowUp") {
      if (this.jumpVertical("up")) {
        ev.preventDefault();
      }
      return;
    }

    if (ev.key === "Tab") {
      const idx = this.inputs.findIndex((entry) => entry.el === input);
      if (idx >= 0) {
        const nextIdx = ev.shiftKey ? idx - 1 : idx + 1;
        if (nextIdx >= 0 && nextIdx < this.inputs.length) {
          ev.preventDefault();
          const target = this.inputs[nextIdx];
          this.focusLocation(target.loc, ev.shiftKey ? target.el.value.length : 0);
        }
      }
      return;
    }

    if (ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      if (loc.path.length > 0) {
        const topStep = loc.path[loc.path.length - 1];
        if (topStep.branch === "num") {
          this.jumpVertical("down");
        } else {
          this.exitCurrentWidget();
        }
        return;
      }
      this.selStart = start;
      this.selEnd = end;
      this.activeLoc = loc;
      this.insertLineBreakAtActive();
      return;
    }

    if (ev.key === "ArrowLeft" && start === 0 && end === 0) {
      const idx = this.inputs.findIndex((entry) => entry.el === input);
      if (idx > 0) {
        ev.preventDefault();
        const prev = this.inputs[idx - 1];
        this.focusLocation(prev.loc, prev.el.value.length);
      }
      return;
    }

    if (ev.key === "ArrowRight" && start === input.value.length && end === input.value.length) {
      const idx = this.inputs.findIndex((entry) => entry.el === input);
      if (idx >= 0 && idx + 1 < this.inputs.length) {
        ev.preventDefault();
        const next = this.inputs[idx + 1];
        this.focusLocation(next.loc, 0);
      }
      return;
    }

    if (ev.key === "Backspace" && start === 0 && end === 0) {
      const arr = this.getSlotArray(loc.lineIdx, loc.path);
      if (!arr) return;

      // Backspace at start of text token right after a widget -> focus inside last slot or delete empty widget
      if (loc.tokenIdx > 0) {
        const prevNode = arr[loc.tokenIdx - 1];
        if (prevNode && prevNode.kind !== "text") {
          ev.preventDefault();
          if (this.isWidgetEmpty(prevNode)) {
            arr.splice(loc.tokenIdx - 1, 1);
            const normalized = normalizeSlotArray(arr);
            arr.splice(0, arr.length, ...normalized);
            this.renderSurface();
            this.syncTextFromAst(true);
            this.focusLocation({ lineIdx: loc.lineIdx, path: loc.path, tokenIdx: Math.max(0, loc.tokenIdx - 2) });
          } else {
            const branch: SlotPathStep["branch"] = prevNode.kind === "frac" ? "den" : "body";
            this.focusLocation({
              lineIdx: loc.lineIdx,
              path: [...loc.path, { nodeIndex: loc.tokenIdx - 1, branch }],
              tokenIdx: 0,
            });
          }
          return;
        }
      }

      // Backspace inside an empty widget slot -> remove empty widget cleanly
      if (loc.path.length > 0 && input.value.length === 0) {
        const parentStep = loc.path[loc.path.length - 1];
        const parentPath = loc.path.slice(0, -1);
        const parentArr = this.getSlotArray(loc.lineIdx, parentPath);
        const widget = parentArr?.[parentStep.nodeIndex];
        if (parentArr && widget && this.isWidgetEmpty(widget)) {
          ev.preventDefault();
          const prevTextIdx = Math.max(0, parentStep.nodeIndex - 1);
          const prevLen = parentArr[prevTextIdx]?.kind === "text" ? parentArr[prevTextIdx].text.length : 0;
          parentArr.splice(parentStep.nodeIndex, 1);
          const normalized = normalizeSlotArray(parentArr);
          parentArr.splice(0, parentArr.length, ...normalized);
          this.renderSurface();
          this.syncTextFromAst(true);
          this.focusLocation({ lineIdx: loc.lineIdx, path: parentPath, tokenIdx: prevTextIdx }, prevLen);
          return;
        }
      }

      // Backspace at very start of line > 0 -> merge with previous line
      if (loc.path.length === 0 && loc.tokenIdx === 0 && loc.lineIdx > 0) {
        ev.preventDefault();
        const prevLine = this.lines[loc.lineIdx - 1];
        const curLine = this.lines[loc.lineIdx];
        const prevLastIdx = Math.max(0, prevLine.length - 1);
        const prevLastNode = prevLine[prevLastIdx];
        const joinCaret = prevLastNode?.kind === "text" ? prevLastNode.text.length : 0;
        const mergedLine = normalizeSlotArray([...prevLine, ...curLine]);
        this.lines.splice(loc.lineIdx - 1, 2, mergedLine);
        this.renderSurface();
        this.syncTextFromAst(true);
        this.focusLocation({ lineIdx: loc.lineIdx - 1, path: [], tokenIdx: prevLastIdx }, joinCaret);
      }
    }
  }

  /**
   * Word-style superscript/subscript toggle: pressing the active mode removes the script,
   * pressing the other mode switches it. An empty selection opens a slot at the caret.
   */
  private toggleScript(kind: "sub" | "sup"): void {
    const lineIdx = this.activeLoc.lineIdx;
    const step = this.activeLoc.path[this.activeLoc.path.length - 1];
    const parentPath = this.activeLoc.path.slice(0, -1);
    const parentArr = this.getSlotArray(lineIdx, parentPath);
    const existing = step && parentArr ? parentArr[step.nodeIndex] : undefined;

    if (step && parentArr && existing && existing.kind === "script") {
      if (existing.script !== kind) {
        existing.script = kind;
        existing.preferUnicode = true;
        this.renderSurface();
        this.syncTextFromAst(true);
        this.focusLocation({ lineIdx, path: this.activeLoc.path, tokenIdx: 0 }, 0);
        return;
      }

      const prefixLen = parentArr
        .slice(0, step.nodeIndex)
        .reduce((sum, n) => sum + (n.kind === "text" ? n.text.length : 0), 0);
      const bodyLen = existing.body.reduce(
        (sum, n) => sum + (n.kind === "text" ? n.text.length : 0),
        0
      );
      parentArr.splice(step.nodeIndex, 1, ...existing.body);
      const normalized = normalizeSlotArray(parentArr);
      parentArr.splice(0, parentArr.length, ...normalized);
      this.renderSurface();
      this.syncTextFromAst(true);

      let remaining = prefixLen + bodyLen;
      let targetTok = 0;
      for (let i = 0; i < normalized.length; i++) {
        const n = normalized[i];
        if (n.kind !== "text") continue;
        targetTok = i;
        if (remaining <= n.text.length) break;
        remaining -= n.text.length;
      }
      this.focusLocation({ lineIdx, path: parentPath, tokenIdx: targetTok }, remaining);
      return;
    }

    const arr = this.getSlotArray(lineIdx, this.activeLoc.path);
    if (!arr) return;
    const tokIdx = this.activeLoc.tokenIdx;
    const node = arr[tokIdx];
    if (!node || node.kind !== "text") return;

    const reg = this.findInput(this.activeLoc);
    const curText = reg ? reg.el.value : node.text;
    const start = Math.max(0, Math.min(this.selStart, curText.length));
    const end = Math.max(start, Math.min(this.selEnd, curText.length));
    const before = curText.slice(0, start);
    const selected = curText.slice(start, end);
    const after = curText.slice(end);

    const widget: MathNode = {
      kind: "script",
      script: kind,
      body: selected
        ? ensureSlotNodes(parseMathExpression(selected, { parseUnicodeScripts: true }))
        : [{ kind: "text", text: "" }],
      preferUnicode: true,
    };

    arr.splice(tokIdx, 1, { kind: "text", text: before }, widget, { kind: "text", text: after });
    const normalized = normalizeSlotArray(arr);
    arr.splice(0, arr.length, ...normalized);
    const widgetIdx = normalized.indexOf(widget);

    this.renderSurface();
    this.syncTextFromAst(true);

    if (selected) {
      this.focusLocation({ lineIdx, path: this.activeLoc.path, tokenIdx: widgetIdx + 1 }, 0);
    } else {
      this.focusLocation(
        {
          lineIdx,
          path: [...this.activeLoc.path, { nodeIndex: widgetIdx, branch: "body" }],
          tokenIdx: 0,
        },
        0
      );
    }
  }

  /**
   * Inserts a symbol or interactive 2D calculator block at the current caret/selection and keeps focus active.
   */
  public applySymbol(item: TiSymbolItem): void {
    if (this.mode === "raw") {
      const isFocused = document.activeElement === this.rawTextarea;
      const start = isFocused ? (this.rawTextarea.selectionStart ?? this.rawSelStart) : this.rawSelStart;
      const end = isFocused ? (this.rawTextarea.selectionEnd ?? this.rawSelEnd) : this.rawSelEnd;
      const outcome = applySymbolToEditorText(this.rawTextarea.value, start, end, item);
      this.rawTextarea.value = outcome.value;
      this.rawSelStart = outcome.selectionStart;
      this.rawSelEnd = outcome.selectionEnd;
      this.onChange(outcome.value);
      this.rawTextarea.focus();
      this.rawTextarea.setSelectionRange(outcome.selectionStart, outcome.selectionEnd);
      return;
    }

    if (item.scriptAction) {
      this.toggleScript(item.scriptAction);
      return;
    }

    const arr = this.getSlotArray(this.activeLoc.lineIdx, this.activeLoc.path);
    if (!arr) return;

    const reg = this.findInput(this.activeLoc);
    const tokIdx = this.activeLoc.tokenIdx;
    const node = arr[tokIdx];
    if (!node || node.kind !== "text") return;

    const curText = reg ? reg.el.value : node.text;
    const start = Math.max(0, Math.min(this.selStart, curText.length));
    const end = Math.max(start, Math.min(this.selEnd, curText.length));
    const before = curText.slice(0, start);
    const selected = curText.slice(start, end);
    const after = curText.slice(end);

    // Interactive 2D structures: fraction, roots, abs, script boxes
    let widget: MathNode | null = null;
    let targetBranch: SlotPathStep["branch"] = "body";

    if (item.id === "op-frac") {
      widget = {
        kind: "frac",
        num: ensureSlotNodes(parseMathExpression(selected, { parseUnicodeScripts: true })),
        den: [{ kind: "text", text: "" }],
      };
      targetBranch = selected ? "den" : "num";
    } else if (item.id === "op-sqrt" || item.id === "op-cbrt" || item.id === "op-fourthrt") {
      const deg = item.id === "op-cbrt" ? "3" : item.id === "op-fourthrt" ? "4" : "";
      widget = {
        kind: "root",
        // Degree field is always present; empty means a plain square root.
        deg: [{ kind: "text", text: deg }],
        body: ensureSlotNodes(parseMathExpression(selected, { parseUnicodeScripts: true })),
      };
      targetBranch = "body";
    } else if (item.id === "op-abs") {
      widget = {
        kind: "abs",
        body: ensureSlotNodes(parseMathExpression(selected, { parseUnicodeScripts: true })),
      };
      targetBranch = "body";
    }

    if (widget) {
      const replacement: MathNode[] = [
        { kind: "text", text: before },
        widget,
        { kind: "text", text: after },
      ];
      arr.splice(tokIdx, 1, ...replacement);
      const normalized = normalizeSlotArray(arr);
      arr.splice(0, arr.length, ...normalized);

      const newWidgetIdx = normalized.indexOf(widget);
      this.renderSurface();
      this.syncTextFromAst(true);

      if (widget.kind !== "frac" && selected.length > 0) {
        // Selected text wrapped in root/abs: place caret right after widget
        this.focusLocation(
          { lineIdx: this.activeLoc.lineIdx, path: this.activeLoc.path, tokenIdx: newWidgetIdx + 1 },
          0
        );
      } else {
        this.focusLocation(
          {
            lineIdx: this.activeLoc.lineIdx,
            path: [...this.activeLoc.path, { nodeIndex: newWidgetIdx, branch: targetBranch }],
            tokenIdx: 0,
          },
          0
        );
      }
      return;
    }

    // Plain character insertion at exact caret inside active slot
    node.text = before + item.insertText + after;
    const caret = start + item.insertText.length;
    if (reg) {
      reg.el.value = node.text;
      this.sizeInputElement(reg.el, reg.el instanceof HTMLTextAreaElement);
      this.syncTextFromAst(true);
      this.focusLocation(this.activeLoc, caret);
    } else {
      this.renderSurface();
      this.syncTextFromAst(true);
      this.focusLocation(this.activeLoc, caret);
    }
  }
}
