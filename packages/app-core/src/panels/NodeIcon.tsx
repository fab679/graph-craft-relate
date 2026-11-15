import { ICONS } from "@graph-craft/canvas";

export function NodeIcon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {name ? <path d={ICONS[name]} /> : <path d="M6 6l12 12M18 6L6 18" />}
    </svg>
  );
}
