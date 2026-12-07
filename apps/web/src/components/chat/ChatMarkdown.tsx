import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Renders the small markdown subset Spark replies use (paragraphs, "-"/"*"/"1." lists,
 * **bold**, `code`) as React nodes. No HTML is ever injected.
 */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match = pattern.exec(text);
  let i = 0;
  while (match !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-b${i}`} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      );
    } else {
      nodes.push(
        <code
          key={`${keyPrefix}-c${i}`}
          className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] text-foreground"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    last = match.index + token.length;
    i++;
    match = pattern.exec(text);
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

type Block = { type: "p"; lines: string[] } | { type: "ul" | "ol"; items: string[] };

function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  for (const rawLine of source.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trimEnd();
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    const current = blocks[blocks.length - 1];
    if (bullet?.[1] !== undefined) {
      if (current?.type === "ul") current.items.push(bullet[1]);
      else blocks.push({ type: "ul", items: [bullet[1]] });
    } else if (ordered?.[1] !== undefined) {
      if (current?.type === "ol") current.items.push(ordered[1]);
      else blocks.push({ type: "ol", items: [ordered[1]] });
    } else if (line.trim() === "") {
      blocks.push({ type: "p", lines: [] });
    } else if (current?.type === "p") {
      current.lines.push(line.trim());
    } else {
      blocks.push({ type: "p", lines: [line.trim()] });
    }
  }
  return blocks.filter((b) => (b.type === "p" ? b.lines.length > 0 : b.items.length > 0));
}

export interface ChatMarkdownProps {
  content: string;
  className?: string;
}

export function ChatMarkdown({ content, className }: ChatMarkdownProps) {
  const blocks = parseBlocks(content);
  return (
    <div className={cn("space-y-2", className)}>
      {blocks.map((block, idx) => {
        const key = `blk-${idx}`;
        if (block.type === "p") {
          return (
            <p key={key}>
              {block.lines.map((line, lineIdx) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: lines are derived from immutable text and never reorder
                <Fragment key={`${key}-l${lineIdx}`}>
                  {lineIdx > 0 && <br />}
                  {renderInline(line, `${key}-l${lineIdx}`)}
                </Fragment>
              ))}
            </p>
          );
        }
        const ListTag = block.type === "ul" ? "ul" : "ol";
        return (
          <ListTag
            key={key}
            className={cn(
              "space-y-1 pl-4",
              block.type === "ul" ? "list-disc marker:text-ember-500" : "list-decimal"
            )}
          >
            {block.items.map((item, itemIdx) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: list items are derived from immutable text and never reorder
              <li key={`${key}-i${itemIdx}`}>{renderInline(item, `${key}-i${itemIdx}`)}</li>
            ))}
          </ListTag>
        );
      })}
    </div>
  );
}
