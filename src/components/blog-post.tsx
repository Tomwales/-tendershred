import type { ReactNode } from "react";

import { renderInline } from "~/components/solution-page";
import type { BlogBlock } from "~/lib/blog";

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left">
        <thead>
          <tr className="border-b border-line">
            {head.map((cell) => (
              <th
                key={cell}
                scope="col"
                className="px-4 py-3 font-mono text-[10px] font-normal uppercase tracking-[0.16em] text-soft"
              >
                {renderInline(cell)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.join("|")}
              className="border-b border-hairline align-top last:border-b-0"
            >
              {row.map((cell, cellIndex) =>
                cellIndex === 0 ? (
                  <th
                    key={cellIndex}
                    scope="row"
                    className="whitespace-nowrap px-4 py-3 text-[14px] font-semibold text-ink"
                  >
                    {renderInline(cell)}
                  </th>
                ) : (
                  <td
                    key={cellIndex}
                    className="px-4 py-3 text-[14px] leading-relaxed text-body"
                  >
                    {renderInline(cell)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Renders a post's parsed markdown blocks as semantic HTML: H2 sections,
 * paragraphs with inline bold / code / links, lists, the verdict table, the
 * fenced fingerprint block (kept exactly as written, in monospace) and the FAQ.
 */
export function BlogBody({ blocks }: { blocks: BlogBlock[] }) {
  const nodes: ReactNode[] = blocks.map((block, index) => {
    switch (block.kind) {
      case "h2":
        return (
          <h2
            key={index}
            className="mt-12 border-t border-hairline pt-8 text-2xl font-semibold tracking-tight text-ink"
          >
            {block.text}
          </h2>
        );
      case "p":
        if (block.text.startsWith("Last updated")) {
          return (
            <p
              key={index}
              className="font-mono text-[11px] uppercase tracking-[0.16em] text-soft"
            >
              {block.text}
            </p>
          );
        }
        return (
          <p key={index} className="max-w-3xl text-[15px] leading-relaxed text-body">
            {renderInline(block.text)}
          </p>
        );
      case "ul":
        return (
          <ul
            key={index}
            className="max-w-3xl list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-body marker:text-faint"
          >
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{renderInline(item)}</li>
            ))}
          </ul>
        );
      case "ol":
        return (
          <ol
            key={index}
            className="max-w-3xl list-decimal space-y-2 pl-5 text-[15px] leading-relaxed text-body marker:font-mono marker:text-[13px] marker:text-soft"
          >
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{renderInline(item)}</li>
            ))}
          </ol>
        );
      case "table":
        return (
          <div key={index} className="card-elevated max-w-3xl overflow-hidden">
            <Table head={block.head} rows={block.rows} />
          </div>
        );
      case "code":
        return (
          <pre
            key={index}
            className="max-w-3xl overflow-x-auto rounded-xl border border-line bg-well p-4 font-mono text-[12.5px] leading-relaxed text-ink"
          >
            {block.text}
          </pre>
        );
      case "faq":
        return (
          <div key={index} className="max-w-3xl space-y-6">
            {block.items.map((item) => (
              <div key={item.question}>
                <h3 className="text-[16px] font-semibold leading-snug text-ink">
                  {item.question}
                </h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-body">{item.answer}</p>
              </div>
            ))}
          </div>
        );
    }
  });

  return <div className="mt-6 flex flex-col gap-5">{nodes}</div>;
}
