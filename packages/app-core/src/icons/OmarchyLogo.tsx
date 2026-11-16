/** Omarchy mark. Inline and `currentColor`, so it follows the active accent. */
const OMARCHY =
  "m1200 1200h-480v-80h400v-1040h-479.996v160h-400v720h720v-720h-80v-80h159.996v880h-400v160h-640v-1200h1200zm-1120-80h480v-80h-400l.004-400h-80.004zm0-560h80.004v-400h400v-80h-480.004z";

export function OmarchyLogo({ mark = false, className }: { mark?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 1200 1200" fill="currentColor" className={className} aria-hidden="true" data-mark={mark ? "true" : undefined}>
      <path clipRule="evenodd" fillRule="evenodd" d={OMARCHY} />
    </svg>
  );
}
