import { DOCK_ICON_PATHS } from "./dock";

export type IconKey = keyof typeof DOCK_ICON_PATHS;

export interface IconProps {
  name: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

/** Renders a custom-set glyph; unknown names fall back to the `info` glyph. */
export function Icon({ name, size = 18, strokeWidth = 2, className }: IconProps) {
  const paths = (DOCK_ICON_PATHS as Record<string, React.ReactNode>)[name] ?? DOCK_ICON_PATHS.info;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths}
    </svg>
  );
}
