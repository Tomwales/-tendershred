import {
  CircleSlash,
  FileText,
  Info,
  ListChecks,
  PenLine,
  Quote,
  Scale,
  ScanText,
  ShieldCheck,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import type { ReactNode } from "react";

type IconType = typeof Info;

/**
 * Card shared by the inner-page "limits" lists (Solutions, Compare, pricing):
 * the landing page's elevated card with an icon chip and hover lift.
 */
export const limitCardClass = "card-elevated card-interactive h-full p-5";

const ICON_RULES: { pattern: RegExp; icon: IconType }[] = [
  { pattern: /dealbreaker/i, icon: TriangleAlert },
  { pattern: /certificate|issuer|\bverif/i, icon: ShieldCheck },
  { pattern: /legal|advice/i, icon: Scale },
  { pattern: /scanned|text only|text layer/i, icon: ScanText },
  { pattern: /coverage|scoring|keyword|evidence/i, icon: ListChecks },
  { pattern: /discover|submit|submission|portal/i, icon: CircleSlash },
  { pattern: /one person|one account|single-user|seat|multi-user/i, icon: UserRound },
  { pattern: /writ|draft|prose|authoring|outline|writing effort/i, icon: PenLine },
  { pattern: /export|xlsx|excel|markdown|fingerprint|sha-256/i, icon: FileText },
  { pattern: /verbatim|quote|source|viewer|line/i, icon: Quote },
  { pattern: /extract|requirement|parser|reads/i, icon: ScanText },
];

export function limitIconFor(text: string): IconType {
  for (const rule of ICON_RULES) {
    if (rule.pattern.test(text)) return rule.icon;
  }
  return Info;
}

export function LimitIconChip({ icon: Icon }: { icon: IconType }) {
  return (
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-well text-heading">
      <Icon aria-hidden className="h-4 w-4" />
    </span>
  );
}

/**
 * Icon chip plus the card body. Callers wrap it in an `<li>` (or a `<div>`)
 * carrying `limitCardClass`; `text` drives the icon choice, `lead` renders as
 * the bold heading-coloured lead-in.
 */
export function LimitCardBody({
  text,
  lead,
  children,
  icon,
}: {
  text: string;
  lead?: string;
  children?: ReactNode;
  icon?: IconType;
}) {
  const Icon = icon ?? limitIconFor(lead ? `${lead} ${text}` : text);
  return (
    <>
      <LimitIconChip icon={Icon} />
      <div className="mt-4 text-[14px] leading-relaxed text-body">
        {lead ? <span className="font-semibold text-heading">{lead}</span> : null}
        {lead && children != null ? " " : null}
        {children}
      </div>
    </>
  );
}
