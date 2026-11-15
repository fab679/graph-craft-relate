import { useMemo } from "react";
import { Icon } from "../icons";
import type { DateKey } from "../lib/derive";
import { ComboBox } from "./ComboBox";

export interface TimeState {
  on: boolean;
  key: string;
  from: number;
  to: number;
}
export function TimePanel(p: { keys: DateKey[]; time: TimeState; setTime: (t: TimeState) => void; playing: boolean; setPlaying: (b: boolean) => void }) {
  const dk = p.keys.find((k) => k.key === p.time.key);
  const bins = useMemo(() => {
    if (!dk) return [];
    const n = 36;
    const out = new Array(n).fill(0);
    const span = dk.max - dk.min || 1;
    for (const v of dk.values) out[Math.min(n - 1, Math.floor(((v - dk.min) / span) * n))]++;
    const top = Math.max(...out, 1);
    return out.map((c) => c / top);
  }, [dk]);
  if (!p.keys.length) return <p className="hint">No date properties found. Add a property such as <code>date: 2024-05-12</code> to nodes or relationships and a timeline appears here.</p>;
  const span = (dk?.max ?? 1) - (dk?.min ?? 0) || 1;
  const pos = (t: number) => Math.round(((t - (dk?.min ?? 0)) / span) * 1000);
  const at = (v: number) => (dk?.min ?? 0) + (v / 1000) * span;
  const fmt = (t: number) => new Date(t).toISOString().slice(0, 10);
  return (
    <>
      <label className="check"><input type="checkbox" checked={p.time.on} onChange={(e) => p.setTime({ ...p.time, on: e.target.checked })} />Filter by time</label>
      <ComboBox
        value={p.time.key}
        options={p.keys.map((k) => ({ value: k.key, label: k.key, hint: String(k.values.length) }))}
        onChange={(v) => { const k = p.keys.find((x) => x.key === v)!; p.setTime({ on: p.time.on, key: k.key, from: k.min, to: k.max }); }}
        ariaLabel="Date property"
      />
      <div className="histo" aria-hidden>
        {bins.map((h, i) => {
          const t = (dk?.min ?? 0) + ((i + 0.5) / bins.length) * span;
          return <i key={i} className={t >= p.time.from && t <= p.time.to ? "in" : ""} style={{ height: `${8 + h * 92}%` }} />;
        })}
      </div>
      <div className="range2">
        <input type="range" min={0} max={1000} value={pos(p.time.from)} aria-label="Start date" onChange={(e) => p.setTime({ ...p.time, on: true, from: Math.min(at(Number(e.target.value)), p.time.to) })} />
        <input type="range" min={0} max={1000} value={pos(p.time.to)} aria-label="End date" onChange={(e) => p.setTime({ ...p.time, on: true, to: Math.max(at(Number(e.target.value)), p.time.from) })} />
      </div>
      <div className="row between"><span className="hint">{fmt(p.time.from)}</span><span className="hint">{fmt(p.time.to)}</span></div>
      <div className="row">
        <button className="btn" onClick={() => p.setPlaying(!p.playing)}><Icon name={p.playing ? "pause" : "play"} size={16} strokeWidth={1.8} /> {p.playing ? "Pause" : "Play window"}</button>
        <button className="btn" onClick={() => dk && p.setTime({ ...p.time, from: dk.min, to: dk.max })}>Full range</button>
      </div>
    </>
  );
}
