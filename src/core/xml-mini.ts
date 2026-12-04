export interface XmlNode {
  tag: string;
  localName: string;
  attrs: Record<string, string>;
  children: Array<XmlNode | string>;
}

export function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    switch (entity) {
      case "amp":
        return "&";
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "quot":
        return '"';
      case "apos":
        return "'";
      case "nbsp":
        return " ";
      case "ndash":
        return "–";
      case "mdash":
        return "—";
      case "hellip":
        return "…";
      case "laquo":
        return "«";
      case "raquo":
        return "»";
      case "bdquo":
        return "„";
      case "rdquo":
        return "”";
      case "lsquo":
        return "‘";
      case "rsquo":
        return "’";
      case "middot":
        return "·";
      case "times":
        return "×";
      case "divide":
        return "÷";
      case "minus":
        return "−";
      case "plusmn":
        return "±";
      case "le":
        return "≤";
      case "ge":
        return "≥";
      case "ne":
        return "≠";
      case "pi":
        return "π";
      case "mu":
        return "μ";
      case "alpha":
        return "α";
      case "beta":
        return "β";
      case "gamma":
        return "γ";
      case "delta":
        return "δ";
      case "Delta":
        return "Δ";
      case "Omega":
        return "Ω";
      case "omega":
        return "ω";
      default:
        return full;
    }
  });
}

function localPart(tag: string): string {
  const idx = tag.indexOf(":");
  return idx >= 0 ? tag.slice(idx + 1) : tag;
}

/**
 * Lightweight pure-TS XML parser for OOXML/ODF documents (works identically in Browser, Electron, Android, and Node).
 */
export function parseXmlTree(xml: string): XmlNode {
  const root: XmlNode = { tag: "__root__", localName: "__root__", attrs: {}, children: [] };
  const stack: XmlNode[] = [root];

  let i = 0;
  const len = xml.length;

  while (i < len) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) {
      const tail = xml.slice(i);
      if (tail) stack[stack.length - 1].children.push(decodeXmlEntities(tail));
      break;
    }

    if (lt > i) {
      const text = xml.slice(i, lt);
      if (text) stack[stack.length - 1].children.push(decodeXmlEntities(text));
    }

    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt + 4);
      i = end < 0 ? len : end + 3;
      continue;
    }

    if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt + 9);
      if (end < 0) break;
      stack[stack.length - 1].children.push(xml.slice(lt + 9, end));
      i = end + 3;
      continue;
    }

    if (xml.startsWith("<?", lt) || xml.startsWith("<!", lt)) {
      const end = xml.indexOf(">", lt + 2);
      i = end < 0 ? len : end + 1;
      continue;
    }

    if (xml[lt + 1] === "/") {
      const gt = xml.indexOf(">", lt + 2);
      if (gt < 0) break;
      const closeTag = xml.slice(lt + 2, gt).trim();
      for (let s = stack.length - 1; s >= 1; s--) {
        if (stack[s].tag === closeTag || stack[s].localName === localPart(closeTag)) {
          stack.length = s;
          break;
        }
      }
      i = gt + 1;
      continue;
    }

    // Opening tag
    let pos = lt + 1;
    while (pos < len && !/[\s/>]/.test(xml[pos])) pos++;
    const tagName = xml.slice(lt + 1, pos);
    if (!tagName) {
      i = lt + 1;
      continue;
    }

    const attrs: Record<string, string> = {};
    let selfClosing = false;
    while (pos < len) {
      while (pos < len && /\s/.test(xml[pos])) pos++;
      if (pos >= len) break;
      if (xml[pos] === "/" && xml[pos + 1] === ">") {
        selfClosing = true;
        pos += 2;
        break;
      }
      if (xml[pos] === ">") {
        pos++;
        break;
      }

      const attrStart = pos;
      while (pos < len && !/[\s=/>]/.test(xml[pos])) pos++;
      const attrName = xml.slice(attrStart, pos);
      while (pos < len && /\s/.test(xml[pos])) pos++;
      let attrVal = "";
      if (xml[pos] === "=") {
        pos++;
        while (pos < len && /\s/.test(xml[pos])) pos++;
        const quote = xml[pos];
        if (quote === '"' || quote === "'") {
          pos++;
          const valStart = pos;
          const endQ = xml.indexOf(quote, pos);
          if (endQ >= 0) {
            attrVal = decodeXmlEntities(xml.slice(valStart, endQ));
            pos = endQ + 1;
          } else {
            attrVal = decodeXmlEntities(xml.slice(valStart));
            pos = len;
          }
        } else {
          const valStart = pos;
          while (pos < len && !/[\s/>]/.test(xml[pos])) pos++;
          attrVal = decodeXmlEntities(xml.slice(valStart, pos));
        }
      }
      if (attrName) {
        attrs[attrName] = attrVal;
        const lp = localPart(attrName);
        if (!(lp in attrs)) attrs[lp] = attrVal;
      }
    }

    const node: XmlNode = {
      tag: tagName,
      localName: localPart(tagName),
      attrs,
      children: [],
    };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
    i = pos;
  }

  return root;
}

export function findDescendants(node: XmlNode, localName: string): XmlNode[] {
  const result: XmlNode[] = [];
  for (const child of node.children) {
    if (typeof child === "string") continue;
    if (child.localName === localName) result.push(child);
    result.push(...findDescendants(child, localName));
  }
  return result;
}

export function childElements(node: XmlNode): XmlNode[] {
  return node.children.filter((c): c is XmlNode => typeof c !== "string");
}

export function collectText(node: XmlNode): string {
  let out = "";
  for (const child of node.children) {
    if (typeof child === "string") {
      out += child;
    } else {
      out += collectText(child);
    }
  }
  return out;
}
