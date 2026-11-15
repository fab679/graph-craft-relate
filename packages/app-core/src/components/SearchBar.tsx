import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, type SchemaView } from '../store';
import { Pattern, norm, parse, vocabTerms } from '../search/parse';
import { NodeTok, Tok, complete, lastTypes, match, nextTypes, propsOf, relOptions, toPatterns, valueJobs } from '../search/builder';
import { hex, onColor } from '@graph-craft/canvas';

type Chip = { t: string; label: string };
type Tab = 'All' | 'Nodes' | 'Relationships' | 'Properties';
type Row = { kind: string; tabs: Tab[]; chips: Chip[]; text?: string; go: () => void };
type Val = { type?: string; pred: string; value: string };
const TABS: Tab[] = ['All', 'Nodes', 'Relationships', 'Properties'];

const tokChips = (t: Tok): Chip[] => t.k === 'rel'
  ? [{ t: 'rel', label: !t.pred ? '(any)' : t.dir === 'in' ? `← ${t.pred}` : `${t.pred} →` }]
  : [{ t: t.type ? 'cat' : 'any', label: t.type ?? '(any)' }, ...t.filters.map(f => ({ t: 'val', label: f.pred ? `${f.pred}: ${f.text}` : `“${f.text}”` }))];

const patChips = (p: Pattern): Chip[] => p.slots.flatMap((s, i) => [
  ...(i ? tokChips({ k: 'rel', pred: p.hops[i - 1].pred, dir: p.hops[i - 1].dir }) : []),
  ...tokChips({ k: 'node', type: s.type, filters: s.filters }),
]);

type Props = {
  v: SchemaView; color: (c: string) => string; actions: string[]; seed: { q: string; n: number };
  onPatterns: (ps: Pattern[]) => void; onSample: () => void; onAction: (a: string) => void; onError: (m: string) => void;
};

export default function SearchBar({ v, color, actions, seed, onPatterns, onSample, onAction, onError }: Props) {
  const { store } = useStore();
  const caps = store.caps;
  const [q, setQ] = useState(''), [toks, setToks] = useState<Tok[]>([]), [propMode, setPropMode] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('All'), [hi, setHi] = useState(0), [focus, setFocus] = useState(false), [vals, setVals] = useState<Val[]>([]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (seed.n) { setQ(seed.q); input.current?.focus(); } }, [seed]);

  const t = q.trim(), last = toks[toks.length - 1], atNode = last?.k === 'node';
  const patterns = useMemo(() => (complete(toks) ? toPatterns(toks, v) : []), [toks, v]);
  const lone = toks.length === 1 && atNode && !(last as NodeTok).type && !(last as NodeTok).filters.length;

  const push = (next: Tok[]) => { setToks(next); setQ(''); setPropMode(null); setHi(0); input.current?.focus(); };
  const clear = () => { setToks([]); setQ(''); setPropMode(null); setHi(0); };
  const pop = () => {
    if (propMode) return setPropMode(null);
    if (last?.k === 'node' && last.filters.length) return push([...toks.slice(0, -1), { ...last, filters: last.filters.slice(0, -1) }]);
    if (toks.length) push(toks.slice(0, -1));
  };
  const runBuilder = () => {
    if (!complete(toks)) return;
    if (lone) return onSample();
    if (!patterns.length) return onError('That pattern has no matches in the graph structure');
    onPatterns(patterns);
  };

  // Types the node being edited / about to be added can have; drives property and value suggestions.
  const types = useMemo(() => (atNode ? lastTypes(toks, v) : toks.length ? nextTypes(toks, v) : null), [toks, v, atNode]);

  // Property-value suggestions come from the database (debounced), like Bloom's property matches.
  useEffect(() => {
    let dead = false; setVals([]);
    const jobs = propMode ? (types ?? [undefined]).slice(0, 3).map(type => ({ type, pred: v.props.find(p => p.name === propMode)! })) : t ? valueJobs(types, v, caps) : [];
    if (!jobs.length) return;
    const timer = setTimeout(async () => {
      const rs = await Promise.all(jobs.map(j => store.suggestValues(j.type, j.pred, t).then(a => a.map(value => ({ type: j.type, pred: j.pred.name, value }))).catch(() => [])));
      if (!dead) setVals(rs.flat());
    }, 200);
    return () => { dead = true; clearTimeout(timer); };
  }, [t, propMode, types, v]);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [], seen = new Set<string>();
    const add = (r: Row) => { const k = r.kind + r.chips.map(c => c.label).join('|'); if (!seen.has(k)) { seen.add(k); out.push(r); } };
    const applyVal = (x: Val) => {
      const f = { pred: x.pred, text: x.value, exact: true };
      if (last?.k === 'node') push([...toks.slice(0, -1), { ...last, type: last.type ?? x.type, filters: [...last.filters, f] }]);
      else push([...toks, { k: 'node', type: x.type, filters: [f] }]);
    };
    const valRows = () => vals.forEach(x => add({ kind: 'Value', tabs: ['Nodes', 'Properties'], go: () => applyVal(x),
      chips: [...(x.type && !atNode ? [{ t: 'cat', label: x.type }] : []), { t: 'prop', label: x.pred }, { t: 'val', label: x.value }] }));

    if (propMode) {
      valRows();
      if (t) add({ kind: 'Value', tabs: ['Properties'], chips: [{ t: 'prop', label: propMode }, { t: 'val', label: `contains “${t}”` }],
        go: () => push([...toks.slice(0, -1), { ...(last as NodeTok), filters: [...(last as NodeTok).filters, { pred: propMode, text: t }] }]) });
      return out;
    }
    if (!toks.length) {
      if (!t) add({ kind: 'Search phrase', tabs: [], chips: [{ t: 'act', label: 'Show me a graph' }], go: onSample });
      if (t.length > 1) add({ kind: 'Full-text', tabs: [], chips: patChips({ slots: [{ filters: [{ text: t }] }], hops: [] }), go: () => { onPatterns([{ slots: [{ filters: [{ text: t }] }], hops: [] }]); setQ(''); } });
      if (t) parse(t, v).forEach(p => add({ kind: 'Graph pattern', tabs: [], chips: patChips(p), text: t, go: () => { onPatterns([p]); setQ(''); } }));
      const m = t.match(/(\S*)$/)![1], head = t.slice(0, t.length - m.length);
      if (t && m) vocabTerms(v).filter(x => x.k !== 'prop' && norm(x.name).startsWith(norm(m)) && norm(x.name) !== norm(m)).slice(0, 4)
        .forEach(x => { const text = head + x.name.replace(/_/g, ' '); parse(text, v).slice(0, 1).forEach(p => add({ kind: 'Graph pattern', tabs: [], chips: patChips(p), text, go: () => { onPatterns([p]); setQ(''); } })); });
    }
    if (!atNode) {
      const ts = nextTypes(toks, v);
      if (match('(any) any', t) || !t) add({ kind: 'Node', tabs: ['Nodes'], chips: [{ t: 'any', label: '(any)' }], go: () => push([...toks, { k: 'node', filters: [] }]) });
      ts.filter(x => match(x, t)).forEach(x => add({ kind: 'Node', tabs: ['Nodes'], chips: [{ t: 'cat', label: x }], go: () => push([...toks, { k: 'node', type: x, filters: [] }]) }));
    } else {
      if (!t || match('(any) any relationship', t)) add({ kind: 'Relationship', tabs: ['Relationships'], chips: [{ t: 'rel', label: '(any)' }], go: () => push([...toks, { k: 'rel', pred: null }]) });
      relOptions(toks, v).filter(o => match(o.pred, t)).forEach(o => add({ kind: 'Relationship', tabs: ['Relationships'], go: () => push([...toks, { k: 'rel', pred: o.pred, dir: o.dir }]),
        chips: [{ t: 'rel', label: o.dir === 'in' ? `← ${o.pred}` : `${o.pred} →` }, ...[...o.other].slice(0, 2).map(c => ({ t: 'cat', label: c }))] }));
      propsOf(types, v, caps).filter(p => t && match(p.name, t)).forEach(p => add({ kind: 'Property', tabs: ['Properties'], chips: [{ t: 'prop', label: p.name }, { t: 'hint', label: caps.typeHint(p.type) }],
        go: () => { setPropMode(p.name); setQ(''); setHi(0); input.current?.focus(); } }));
      if (!t) propsOf(types, v, caps).slice(0, 4).forEach(p => add({ kind: 'Property', tabs: ['Properties'], chips: [{ t: 'prop', label: p.name }, { t: 'hint', label: caps.typeHint(p.type) }],
        go: () => { setPropMode(p.name); setQ(''); setHi(0); input.current?.focus(); } }));
    }
    valRows();
    if (!toks.length && t) actions.filter(a => a.toLowerCase().includes(t.toLowerCase())).slice(0, 3)
      .forEach(a => add({ kind: 'Action', tabs: [], chips: [{ t: 'act', label: a }], go: () => { onAction(a); setQ(''); } }));
    return out;
  }, [q, toks, propMode, vals, v, actions, onPatterns, onSample, onAction]);

  const shown = rows.filter(r => tab === 'All' || r.tabs.includes(tab)).slice(0, 14);
  const cur = Math.min(hi, shown.length - 1);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi(Math.min(cur + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(Math.max(cur - 1, 0)); }
    else if (e.key === 'Tab' && shown[cur]) { e.preventDefault(); const r = shown[cur]; r.text !== undefined ? setQ(r.text) : r.go(); }
    else if (e.key === 'Enter') {
      if (e.ctrlKey || e.metaKey || (!t && !propMode && complete(toks))) { e.preventDefault(); runBuilder(); }
      else if (shown[cur]) shown[cur].go();
    }
    else if (e.key === 'Backspace' && !q) { e.preventDefault(); pop(); }
    else if (e.key === 'Escape') { if (propMode) setPropMode(null); else (e.target as HTMLElement).blur(); }
  };

  const pm = propMode ? v.props.find(p => p.name === propMode) : null;
  return (
    <div className="search">
      <div className={`bar ${focus ? 'focus' : ''}`} onClick={() => input.current?.focus()}>
        {toks.flatMap((x, i) => tokChips(x).map((c, j) => <span key={`${i}-${j}`} className={`chip ${c.t}`} style={c.t === 'cat' ? { background: color(c.label), color: onColor(hex(color(c.label))) } : undefined}>{c.label}</span>))}
        {propMode && <span className="chip prop">{propMode}:</span>}
        <input ref={input} value={q} onChange={e => { setQ(e.target.value); setHi(0); }} onKeyDown={onKey} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
          placeholder={pm ? `Enter ${caps.typeHint(pm.type)} …` : !toks.length ? 'Search a pattern or text, e.g. Person acted in Movie' : atNode ? 'Add a relationship or property…' : 'Choose the next node…'} />
        {(toks.length > 0 || q) && <button className="x" title="Clear" onMouseDown={e => { e.preventDefault(); clear(); }}>✕</button>}
        <button className="play" disabled={!complete(toks)} title={complete(toks) ? 'Run search (Ctrl+Enter)' : 'Finish the pattern with a node to run it'}
          onMouseDown={e => { e.preventDefault(); runBuilder(); }}>▶</button>
      </div>
      {focus && <div className="dd" onMouseDown={e => e.preventDefault()}>
        <div className="tabs">{TABS.map(x => <button key={x} className={tab === x ? 'on' : ''} onClick={() => { setTab(x); setHi(0); }}>{x}</button>)}</div>
        <ul className="sugs">{shown.map((s, i) =>
          <li key={i} className={i === cur ? 'hi' : ''} onClick={s.go} onMouseEnter={() => setHi(i)}>
            <span className="kind">{s.kind}</span>
            {s.chips.map((c, j) => <span key={j} className={`chip ${c.t}`} style={c.t === 'cat' ? { background: color(c.label), color: onColor(hex(color(c.label))) } : undefined}>{c.label}</span>)}
          </li>)}
          {!shown.length && <li className="none">No suggestions{tab !== 'All' ? ` in ${tab}` : ''}</li>}
        </ul>
        <div className="keys"><b>Tab</b> add · <b>Enter</b> add / run · <b>⌫</b> remove last · <b>Ctrl+Enter</b> run</div>
      </div>}
    </div>
  );
}
