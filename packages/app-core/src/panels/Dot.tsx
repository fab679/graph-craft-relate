/** 10px color dot for layer/result rows. */
export function ColorDot({ color }: { color: string }) {
  return <i aria-hidden style={{ width: 10, height: 10, borderRadius: "50%", background: color, flex: "none" }} />;
}
