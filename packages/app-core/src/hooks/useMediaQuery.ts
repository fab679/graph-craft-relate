import { useEffect, useState } from "react";

/** Reactive matchMedia (SSR-safe: false until mounted). */
export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(
    () => typeof matchMedia === "function" && matchMedia(query).matches,
  );
  useEffect(() => {
    const mq = matchMedia(query);
    const onChange = () => setMatch(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return match;
}
