import { ColorDot } from "./Dot";

/** Layers panel: every node label and relationship type in the DATABASE
 * (the legend only keys the canvas). Load pulls a type in; Hide/Show flips
 * visibility for types already on the canvas. */
export function LayersPanel(p: {
  types: { t: string; n: number; color: string; hidden: boolean }[];
  rels: { pred: string; n: number; color: string; title: string; hidden: boolean }[];
  onLoadType: (t: string) => void;
  onToggleType: (t: string) => void;
  onLoadRel: (pred: string) => void;
  onToggleRel: (pred: string) => void;
}) {
  if (!p.types.length && !p.rels.length) {
    return <p className="hint">No schema yet. Nothing in the database to list.</p>;
  }
  const name = (label: string, title: string) => (
    <span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={title}>
      {label}
    </span>
  );
  return (
    <>
      {!!p.types.length && <h3 className="sub">Node labels · {p.types.length} in database</h3>}
      {p.types.map(({ t, n, color, hidden }) => (
        <div className={`layer${hidden ? " off" : ""}`} key={t}>
          <ColorDot color={color} />
          {name(t, n ? `${n} on canvas` : "Not on canvas")}
          <span className="count">{n}</span>
          {n > 0 ? (
            <button type="button" className="btn sm" onClick={() => p.onToggleType(t)}>
              {hidden ? "Show" : "Hide"}
            </button>
          ) : (
            <button type="button" className="btn sm" onClick={() => p.onLoadType(t)}>
              Load
            </button>
          )}
        </div>
      ))}
      {!!p.rels.length && <h3 className="sub">Relationship types · {p.rels.length} in database</h3>}
      {p.rels.map(({ pred, n, color, title, hidden }) => (
        <div className={`layer${hidden ? " off" : ""}`} key={pred} title={title || pred}>
          <ColorDot color={color} />
          {name(pred, title ? `${pred} · ${title}` : pred)}
          <span className="count">{n}</span>
          {n > 0 ? (
            <button type="button" className="btn sm" onClick={() => p.onToggleRel(pred)}>
              {hidden ? "Show" : "Hide"}
            </button>
          ) : (
            <button type="button" className="btn sm" onClick={() => p.onLoadRel(pred)}>
              Load
            </button>
          )}
        </div>
      ))}
    </>
  );
}
