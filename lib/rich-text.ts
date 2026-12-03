import type { JSONContent } from "@tiptap/core";

/**
 * Plain-text version of the compose editor's document, sent alongside the
 * HTML so text-only mail clients (and spam filters) get a faithful copy.
 * Paragraphs are single lines, matching the editor's no-margin spacing.
 */
export function docToText(doc: JSONContent): string {
  return blocks(doc.content ?? [], "").replace(/\n+$/, "");
}

function blocks(nodes: JSONContent[], prefix: string): string {
  let out = "";
  for (const node of nodes) {
    switch (node.type) {
      case "paragraph":
        out += `${prefix}${inline(node.content ?? []).replace(/\n/g, `\n${prefix}`)}\n`;
        break;
      case "blockquote":
        out += blocks(node.content ?? [], `${prefix}> `);
        break;
      case "bulletList":
      case "orderedList": {
        let n = Number(node.attrs?.start ?? 1);
        for (const item of node.content ?? []) {
          const marker = node.type === "bulletList" ? "- " : `${n++}. `;
          const body = blocks(item.content ?? [], "");
          const indent = " ".repeat(marker.length);
          out += body
            .replace(/\n$/, "")
            .split("\n")
            .map((line, i) => `${prefix}${i === 0 ? marker : indent}${line}`)
            .join("\n");
          out += "\n";
        }
        break;
      }
      default:
        if (node.content) out += blocks(node.content, prefix);
    }
  }
  return out;
}

function inline(nodes: JSONContent[]): string {
  return nodes
    .map((node) => {
      if (node.type === "hardBreak") return "\n";
      const text = node.text ?? "";
      const href = node.marks?.find((m) => m.type === "link")?.attrs?.href as
        | string
        | undefined;
      return href && href !== text && `mailto:${text}` !== href ? `${text} (${href})` : text;
    })
    .join("");
}
