import type { ReactNode } from "react";

import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";

type Block =
  | { kind: "h1"; text: string }
  | { kind: "h2"; text: string }
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] };

/** Minimal, deterministic markdown reader: headings, paragraphs and bullet lists. */
function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ kind: "p", text: paragraph.join("\n") });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list && list.length > 0) {
      blocks.push({ kind: "ul", items: list });
    }
    list = null;
  };

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (line === "") {
      flushParagraph();
      flushList();
      continue;
    }
    if (line.startsWith("## ")) {
      flushParagraph();
      flushList();
      blocks.push({ kind: "h2", text: line.slice(3).trim() });
      continue;
    }
    if (line.startsWith("# ")) {
      flushParagraph();
      flushList();
      blocks.push({ kind: "h1", text: line.slice(2).trim() });
      continue;
    }
    if (line.startsWith("- ")) {
      flushParagraph();
      list = list ?? [];
      list.push(line.slice(2).trim());
      continue;
    }
    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();
  return blocks;
}

const EMAIL_PATTERN = /([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;

/**
 * Render a run of text, splitting any email address across separate elements.
 * Cloudflare's "Email Address Obfuscation" rewrites a contiguous address in the
 * HTML into "[email protected]" for clients without JS, which makes the contact
 * line on the legal pages unreadable. A tag boundary between the local part, the
 * @ and the domain keeps the address visible to every reader.
 */
function renderText(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  EMAIL_PATTERN.lastIndex = 0;
  while ((match = EMAIL_PATTERN.exec(text)) !== null) {
    if (match.index > last) out.push(text.slice(last, match.index));
    out.push(<span key={`${keyBase}-local-${index}`}>{match[1]}</span>);
    out.push(<span key={`${keyBase}-at-${index}`}>@</span>);
    out.push(<span key={`${keyBase}-domain-${index}`}>{match[2]}</span>);
    last = match.index + match[0].length;
    index += 1;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Inline **bold** and source line breaks only, the legal copy uses nothing else. */
function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-ink">
          {renderText(part.slice(2, -2), `b${index}`)}
        </strong>
      );
    }
    const lines = part.split("\n");
    return (
      <span key={index}>
        {lines.map((line, lineIndex) => (
          <span key={lineIndex}>
            {lineIndex > 0 ? <br /> : null}
            {renderText(line, `t${index}-${lineIndex}`)}
          </span>
        ))}
      </span>
    );
  });
}

export function LegalPage({ markdown }: { markdown: string }) {
  const blocks = parseMarkdown(markdown);
  const [title, ...rest] = blocks;
  const body = title && title.kind === "h1" ? rest : blocks;

  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader maxWidth="max-w-6xl" />
      <main className="mx-auto max-w-6xl px-5 pb-24 pt-10 sm:px-8">
      <article className="mx-auto max-w-3xl">
        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
          Legal // TenderShred
        </p>
        {title && title.kind === "h1" ? (
          <h1 className="mt-4 text-balance font-mono text-3xl font-semibold leading-[1.15] tracking-tight text-ink sm:text-4xl">
            {title.text}
          </h1>
        ) : null}

        <div className="mt-8 space-y-5">
          {body.map((block, index) => {
            if (block.kind === "h2") {
              return (
                <h2
                  key={index}
                  className="mt-10 border-t border-hairline pt-6 font-mono text-[12px] uppercase tracking-[0.22em] text-brand"
                >
                  {block.text}
                </h2>
              );
            }
            if (block.kind === "h1") {
              return (
                <h2
                  key={index}
                  className="mt-10 font-mono text-lg font-semibold tracking-tight text-ink"
                >
                  {block.text}
                </h2>
              );
            }
            if (block.kind === "ul") {
              return (
                <ul key={index} className="space-y-2 text-[15px] leading-relaxed text-body">
                  {block.items.map((item, itemIndex) => (
                    <li key={itemIndex} className="flex gap-2.5">
                      <span aria-hidden className="pt-0.5 text-brand">
                        ·
                      </span>
                      <span>{renderInline(item)}</span>
                    </li>
                  ))}
                </ul>
              );
            }
            return (
              <p key={index} className="text-[15px] leading-relaxed text-body">
                {renderInline(block.text)}
              </p>
            );
          })}
        </div>
      </article>
      </main>
      <SiteFooter maxWidth="max-w-6xl" />
    </div>
  );
}
