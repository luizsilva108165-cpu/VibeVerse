interface ProgressiveFrostProps {
  /** Height class for the frosted bottom region (e.g. 'h-[58%]', 'h-24', 'h-32'). */
  heightClass?: string;
  className?: string;
}

/**
 * Apple Music-inspired progressive frosted-glass blur overlay.
 * Keeps the upper image completely sharp while smoothly ramping blur
 * behind overlaid lower text — zero dark gradients or opaque bars.
 */
export function ProgressiveFrost({
  heightClass = 'h-[58%]',
  className = '',
}: ProgressiveFrostProps) {
  return (
    <div
      aria-hidden="true"
      className={`vv-progressive-frost ${heightClass} ${className}`}
    >
      <span className="vv-frost-layer vv-frost-1" />
      <span className="vv-frost-layer vv-frost-2" />
      <span className="vv-frost-layer vv-frost-3" />
      <span className="vv-frost-layer vv-frost-4" />
    </div>
  );
}
