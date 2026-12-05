import React from "react";
import { renderInline } from "../MarkdownLite";

// Rendu des réponses de Kocc Barma Bureau : comme MarkdownLite (gras,
// italique, listes), plus les titres et les tableaux simples dont les
// rapports ont besoin. Le même rendu sert à l'impression et à l'export Word.

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

const isTableSeparator = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

export const ReportMarkdown: React.FC<{ text: string }> = ({ text }) => {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trimEnd();
    const trimmed = line.trim();

    if (trimmed === "" || /^(-{3,}|\*{3,})$/.test(trimmed)) {
      i++;
      continue;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const cls =
        level <= 1
          ? "text-lg font-extrabold mt-3 mb-1.5"
          : level === 2
            ? "text-base font-bold mt-3 mb-1"
            : "text-sm font-bold mt-2 mb-1";
      const Tag = (level <= 1 ? "h2" : level === 2 ? "h3" : "h4") as "h2" | "h3" | "h4";
      blocks.push(
        <Tag key={i} className={cls}>
          {renderInline(heading[2], `h-${i}`, false)}
        </Tag>
      );
      i++;
      continue;
    }

    // Tableau : ligne d'en-tête « | a | b | », puis « |---|---| ».
    if (trimmed.startsWith("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`t-${i}`} className="overflow-x-auto my-2">
          <table className="min-w-full text-xs border-collapse">
            <thead>
              <tr>
                {header.map((cell, c) => (
                  <th key={c} className="border border-slate-300 bg-slate-100 px-2 py-1 text-left font-bold">
                    {renderInline(cell, `th-${i}-${c}`, false)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} className="border border-slate-300 px-2 py-1 align-top">
                      {renderInline(cell, `td-${i}-${r}-${c}`, false)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    const bullet = /^[-•*]\s+/;
    const numbered = /^\d+[.)]\s+/;
    if (bullet.test(trimmed) || numbered.test(trimmed)) {
      const ordered = numbered.test(trimmed);
      const pattern = ordered ? numbered : bullet;
      const items: string[] = [];
      while (i < lines.length && pattern.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(pattern, ""));
        i++;
      }
      const ListTag = ordered ? "ol" : "ul";
      blocks.push(
        <ListTag key={`l-${i}`} className={`${ordered ? "list-decimal" : "list-disc"} pl-5 space-y-0.5 my-1.5`}>
          {items.map((item, n) => (
            <li key={n}>{renderInline(item, `li-${i}-${n}`, false)}</li>
          ))}
        </ListTag>
      );
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="mb-2 last:mb-0">
        {renderInline(trimmed, `p-${i}`, false)}
      </p>
    );
    i++;
  }

  return <>{blocks}</>;
};

// Texte brut pour coller dans un courriel ou WhatsApp : sans # ni **.
export function markdownToPlainText(text: string): string {
  return text
    .split("\n")
    .filter((line) => !isTableSeparator(line))
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/, "")
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1$2")
        .replace(/`(.+?)`/g, "$1")
        .replace(/^\s*[-*]\s+/, "• ")
        .replace(/^\|(.*)\|$/, (_m, inner: string) => inner.split("|").map((c) => c.trim()).join("  ·  "))
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
