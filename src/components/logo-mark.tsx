/**
 * TenderShred mark: a sheet of paper cut into three diagonal red strips.
 * Traced from ideas/logo-option-1-shredded-sheet.png; strip edges and the two
 * cut gaps are widened slightly so the mark still reads as three pieces at 16px.
 */
const STRIPS = [
  "M15.56 9.35 L47 9.35 L44.74 13.37 L10.2 20.14 Z",
  "M8.61 23.33 L42.92 16.6 L38.76 23.99 L5 30.6 Z",
  "M3.52 33.58 L37.06 27 L30.51 38.65 L1 38.65 Z",
];

export function LogoMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      shapeRendering="geometricPrecision"
    >
      {STRIPS.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
