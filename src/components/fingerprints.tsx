/** The two SHA-256 fingerprints, shared by the project view and the share page. */

export function Fingerprints({ source, matrix }: { source: string; matrix: string }) {
  return (
    <div>
    <dl
      aria-label="Fingerprints"
      className="mt-4 grid gap-1 rounded-[2px] border border-ink bg-paper px-3 py-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-soft sm:max-w-2xl"
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <dt className="text-muted">source sha-256</dt>
        <dd className="break-all normal-case tracking-normal text-body">{source}</dd>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <dt className="text-muted">matrix sha-256</dt>
        <dd className="break-all normal-case tracking-normal text-body">{matrix}</dd>
      </div>
    </dl>
    <p className="mt-1 font-mono text-[10px] normal-case tracking-normal text-muted sm:max-w-2xl">
      Same document, same matrix: the same tender text always hashes to the same pair.
    </p>
    </div>
  );
}
