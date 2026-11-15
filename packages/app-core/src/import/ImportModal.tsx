/**
 * Import modal: source → profile → model → preview → run. Composes the app's
 * dialog system (portal + gc-dialog + useDialogBehavior + ComboBox + chips).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../icons";
import { ComboBox } from "../panels/ComboBox";
import { useDialogBehavior } from "../panels/Pickers";
import { ImportWorkerClient } from "./worker-client";
import { ModelCanvas } from "./ModelCanvas";
import { normalizeImportModel, validateImportModel } from "./model";
import { RunPanel, type RunState } from "./RunPanel";
import { registerCanvasCommands } from "../canvasCommands";
import { keyOf, type ImportModel, type Importer, type ImportSource, type InferenceResult, type PreviewCounts, type TableProfile } from "./types";

type Step = "source" | "model" | "preview" | "run";

let sourceSeq = 0;

export function ImportModal(p: {
  importer: Importer;
  scalarTypes: string[];
  onClose: () => void;
  onDone: (ids: string[], mode: "open" | "merge") => void;
}) {
  const [step, setStep] = useState<Step>("source");
  const [sources, setSources] = useState<(ImportSource & { file: File })[]>([]);
  const [profiles, setProfiles] = useState<TableProfile[]>([]);
  const [inference, setInference] = useState<InferenceResult | null>(null);
  const [model, setModel] = useState<ImportModel | null>(null);
  const [counts, setCounts] = useState<PreviewCounts | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [run, setRun] = useState<RunState | null>(null);
  const client = useMemo(() => new ImportWorkerClient(), []);
  const cancelled = useRef(false);
  const paused = useRef(false);
  const importedIds = useRef<string[]>([]);
  // Agent collaboration: the draft model is readable and proposable while open.
  const modelRef = useRef(model);
  modelRef.current = model;
  useEffect(() => registerCanvasCommands({
    getImportModel: () => modelRef.current,
    proposeImportModel: (input: { model: unknown }) => {
      const raw = input?.model as ImportModel | null;
      if (!raw || !Array.isArray((raw as ImportModel).entities) || !Array.isArray((raw as ImportModel).rels)) {
        return { ok: false as const, problems: ["Model needs entities[] and rels[]."] };
      }
      const next = normalizeImportModel(raw as ImportModel);
      const problems = validateImportModel(next);
      if (problems.length) return { ok: false as const, problems };
      setModel(next);
      return { ok: true as const };
    },
  }), []);
  useDialogBehavior(p.onClose);
  const host = useMemo(() => document.querySelector(".gc") ?? document.body, []);
  useEffect(() => () => client.terminate(), [client]);

  const addFiles = async (files: FileList | File[]) => {
    setError("");
    for (const file of files) {
      const id = `s${++sourceSeq}`;
      setBusy(`Attaching ${file.name}…`);
      try {
        const meta = await client.attach(id, file.name, file);
        setSources((s) => [...s, { id, name: file.name, size: file.size, format: meta.format, file }]);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }
    setBusy("");
  };

  const runProfile = async () => {
    setBusy("Profiling…");
    setError("");
    try {
      const profs: TableProfile[] = [];
      for (const s of sources) profs.push(await client.profile(s.id));
      setProfiles(profs);
      const inf = await client.infer(sources.map((s) => [s.id, s.name] as [string, string]));
      setInference(inf);
      setModel(normalizeImportModel(inf.model));
      setStep("model");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy("");
  };

  const runPreview = async () => {
    if (!model) return;
    setBusy("Counting…");
    try {
      setCounts(await client.counts(model));
      setStep("preview");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy("");
  };

  const runImport = async () => {
    if (!model) return;
    cancelled.current = false;
    paused.current = false;
    importedIds.current = [];
    const st: RunState = { phase: "running", nodes: 0, edges: 0, skipped: 0, quarantined: [], startedAt: Date.now() };
    setRun({ ...st });
    setStep("run");
    const tick = () => setRun({ ...st });
    try {
      const session = await p.importer.begin(model, profiles);
      // entities first, chunked; key maps resolve relationship endpoints later
      const keyMaps = new Map<string, Map<string, string>>();
      for (const e of model.entities) {
        const map = new Map<string, string>();
        keyMaps.set(e.id, map);
        let offset = 0;
        for (;;) {
          if (cancelled.current) { st.phase = "cancelled"; tick(); return; }
          while (paused.current && !cancelled.current) await new Promise((r) => setTimeout(r, 200));
          if (cancelled.current) { st.phase = "cancelled"; tick(); return; }
          const { rows, done } = await client.rows(e, model, offset, p.importer.caps.batchRows);
          if (!rows.length) break;
          try {
            const ids = await session.addEntities(e, rows);
            for (const [k, id] of ids) { map.set(k, id); importedIds.current.push(id); }
            st.nodes += rows.length;
          } catch (err) {
            st.quarantined.push({ batch: `${e.label} @${offset}`, error: err instanceof Error ? err.message : String(err) });
          }
          tick();
          offset += rows.length;
          if (done) break;
        }
      }
      for (const r of model.rels) {
        const fromMap = keyMaps.get(r.from)!, toMap = keyMaps.get(r.to)!;
        let offset = 0;
        for (;;) {
          if (cancelled.current) { st.phase = "cancelled"; tick(); return; }
          while (paused.current && !cancelled.current) await new Promise((r2) => setTimeout(r2, 200));
          if (cancelled.current) { st.phase = "cancelled"; tick(); return; }
          const { pairs, done } = await client.pairs(r, model, offset, p.importer.caps.batchPairs);
          if (!pairs.length) break;
          const resolved = pairs.flatMap((x) => {
            const f = fromMap.get(keyOf(x.fromKey)), t = toMap.get(keyOf(x.toKey));
            if (!f || !t) { st.skipped++; return []; }
            return [{ fromId: f, toId: t, props: x.props }];
          });
          try {
            if (resolved.length) st.edges += await session.addRels(r, resolved);
          } catch (err) {
            st.quarantined.push({ batch: `${r.type} @${offset}`, error: err instanceof Error ? err.message : String(err) });
          }
          tick();
          offset += pairs.length;
          if (done) break;
        }
      }
      st.phase = "done";
      tick();
    } catch (e) {
      st.phase = "error";
      st.error = e instanceof Error ? e.message : String(e);
      tick();
    }
  };

  const totalPreview = (counts?.entities.reduce((a, e) => a + e.count, 0) ?? 0) + (counts?.rels.reduce((a, r) => a + r.count, 0) ?? 0);

  return createPortal(
    <div className="gc-dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && step !== "run") p.onClose(); }}>
      <div className="gc-dialog huge" role="dialog" aria-modal="true" aria-label="Import files as a graph">
        <div className="gc-dialog-head">
          <h2>Import files as a graph</h2>
          <button className="x" aria-label="Close" onClick={p.onClose}>
            <Icon name="close" size={16} strokeWidth={1.8} />
          </button>
        </div>
        <div className="gc-dialog-body">
          <div className="seg" role="tablist" aria-label="Import steps">
            {(["source", "model", "preview", "run"] as Step[]).map((s, i) => (
              <button key={s} role="tab" aria-selected={step === s} disabled>{`${i + 1} ${s[0].toUpperCase()}${s.slice(1)}`}</button>
            ))}
          </div>

          {step === "source" && (
            <div className="stack">
              <label
                className="dropzone"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}
              >
                <input type="file" hidden multiple accept=".csv,.tsv,.json,.jsonl,.ndjson,.txt" onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
                <span className="pick-name">Drop CSV / TSV / JSON / JSONL files</span>
                <span className="hint">or click to browse · files stay in your browser · 256 MB max each</span>
              </label>
              {sources.map((s) => (
                <div key={s.id} className="row">
                  <span className="pick-name grow">{s.name}</span>
                  <span className="count">{s.format}</span>
                  <span className="count">{(s.size / 1024).toFixed(0)} KB</span>
                  <button className="mini" onClick={() => { client.release(s.id); setSources((all) => all.filter((x) => x.id !== s.id)); }}>remove</button>
                </div>
              ))}
              {busy && <p className="hint">{busy}</p>}
              {error && <p className="hint" style={{ color: "var(--danger)" }}>{error}</p>}
              <div className="row">
                <button className="btn primary" disabled={!sources.length || !!busy} onClick={runProfile}>Profile &amp; propose model</button>
              </div>
            </div>
          )}

          {step === "model" && model && (
            <div className="stack">
              <ModelCanvas
                model={model} profiles={profiles}
                sources={sources.map((s) => ({ id: s.id, name: s.name }))}
                scalarTypes={p.scalarTypes} onChange={setModel}
              />
              {!!inference?.questions.length && (
                <div className="stack">
                  <h4 className="sub">Open decisions</h4>
                  {inference.questions.map((q) => (
                    <div key={q.id} className="row">
                      <span className="hint grow">{q.text}</span>
                      <div style={{ width: 200, flex: "none" }}>
                        <ComboBox value="" options={q.options.map((o) => ({ value: o, label: o }))} onChange={() => {}} ariaLabel={q.text} placeholder="Decide…" />
                      </div>
                    </div>
                  ))}
                  <p className="hint">Decisions apply in v2 alongside agent proposals — v1 imports the model above as shown.</p>
                </div>
              )}
              {error && <p className="hint" style={{ color: "var(--danger)" }}>{error}</p>}
              <div className="row">
                <button className="btn" onClick={() => setStep("source")}>Back</button>
                <button className="btn primary" disabled={!model.entities.length || validateImportModel(model).length > 0} onClick={runPreview}>Preview counts</button>
              </div>
            </div>
          )}

          {step === "preview" && counts && (
            <div className="stack">
              <div className="row"><span className="pick-name grow">Dry run — nothing written yet</span><span className="count">{totalPreview.toLocaleString()} writes</span></div>
              {counts.entities.map((e) => (
                <div key={e.id} className="row"><span className="chip cat">{e.label}</span><span className="hint grow">nodes</span><span className="count tabular">{e.count.toLocaleString()}</span></div>
              ))}
              {counts.rels.map((r) => (
                <div key={r.id} className="row"><span className="chip rel">{r.type}</span><span className="hint grow">relationships</span><span className="count tabular">{r.count.toLocaleString()}</span></div>
              ))}
              <p className="hint">{p.importer.caps.note}</p>
              <div className="row">
                <button className="btn" onClick={() => setStep("model")}>Back</button>
                <button className="btn primary" onClick={runImport}>Run import</button>
              </div>
            </div>
          )}

          {step === "run" && run && (
            <RunPanel
              run={run} counts={counts} rerunDuplicates={!p.importer.caps.mergeOnKey}
              onPause={() => { paused.current = true; setRun({ ...run, phase: "paused" }); }}
              onResume={() => { paused.current = false; setRun({ ...run, phase: "running" }); }}
              onCancel={() => { cancelled.current = true; }}
              onOpenScene={() => p.onDone(importedIds.current, "open")}
              onMergeScene={() => p.onDone(importedIds.current, "merge")}
              onClose={p.onClose}
            />
          )}
          {busy && step !== "source" && <p className="hint">{busy}</p>}
        </div>
      </div>
    </div>,
    host,
  );
}
