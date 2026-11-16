/** User groups: bubbles, collapse to super-nodes, per-group visibility. */
import { useCallback, useState, type RefObject } from "react";
import type { GraphCanvasHandle, GroupInput } from "@graph-craft/canvas";
import type { GNode } from "../store";
import { GROUP_COLORS, uid } from "../app/constants";
import type { GroupVis } from "../panels";

export function useGroups(p: {
  graph: RefObject<GraphCanvasHandle | null>;
  pos: RefObject<Map<string, GNode>>;
  sel: Set<string>;
  setPosVer: (f: (x: number) => number) => void;
}) {
  const [groups, setGroups] = useState<GroupInput[]>([]);
  const [collapsed, setCollapsed] = useState<Record<string, { x: number; y: number }>>({});
  const [groupVis, setGroupVis] = useState<Record<string, GroupVis>>({});

  const cycleGroupVis = useCallback((id: string) => {
    setGroupVis((vis) => {
      const cur = vis[id] ?? "shown";
      const next = cur === "shown" ? "bubbleOff" : cur === "bubbleOff" ? "hidden" : undefined;
      if (!next) {
        const { [id]: _drop, ...rest } = vis;
        return rest;
      }
      return { ...vis, [id]: next };
    });
  }, []);
  /** Create a group from explicit ids (agent) or the current selection (UI). */
  const createGroup = (nodeIds?: string[], name?: string, color?: string): GroupInput | null => {
    const ids = (Array.isArray(nodeIds) ? nodeIds : [...p.sel]).filter((i) => !i.startsWith("group:"));
    if (!ids.length) return null;
    const g: GroupInput = {
      id: uid("g"),
      name: name?.trim() || `Group ${groups.length + 1}`,
      color: color || GROUP_COLORS[groups.length % GROUP_COLORS.length],
      nodeIds: ids,
    };
    setGroups((gs) => [...gs, { ...g, name: name?.trim() || `Group ${gs.length + 1}`, color: color || GROUP_COLORS[gs.length % GROUP_COLORS.length] }]);
    return g;
  };
  const updateGroup = (id: string, patch: Partial<GroupInput>): GroupInput | null => {
    let out: GroupInput | null = null;
    setGroups((gs) => gs.map((g) => {
      if (g.id !== id) return g;
      out = { ...g, ...patch, id };
      return out;
    }));
    return out;
  };
  const deleteGroup = (id: string): boolean => {
    const had = groups.some((g) => g.id === id);
    setGroups((gs) => gs.filter((g) => g.id !== id));
    setCollapsed((cc) => { const { [id]: _c, ...rest } = cc; return rest; });
    setGroupVis((vis) => { const { [id]: _v, ...rest } = vis; return rest; });
    return had;
  };
  const setGroupVisibility = (id: string, vis: GroupVis | undefined) => {
    setGroupVis((cur) => {
      if (!vis) { const { [id]: _drop, ...rest } = cur; return rest; }
      return { ...cur, [id]: vis };
    });
  };
  const collapseGroup = (g: GroupInput) => {
    const pts = Object.values(p.graph.current?.getPositions(g.nodeIds) ?? {});
    const c = pts.length ? { x: pts.reduce((a, x) => a + x.x, 0) / pts.length, y: pts.reduce((a, x) => a + x.y, 0) / pts.length } : { x: 0, y: 0 };
    p.graph.current?.selectNode(null);
    setCollapsed((cc) => ({ ...cc, [g.id]: c }));
  };
  const expandGroup = (gid: string) => {
    const sp = p.graph.current?.getPositions([`group:${gid}`])[`group:${gid}`];
    p.graph.current?.selectNode(null);
    const g = groups.find((x) => x.id === gid);
    const members = new Set(g?.nodeIds);
    if (g && sp) {
      let i = 0;
      for (const id of members) {
        const n = p.pos.current?.get(id);
        if (!n) continue;
        const a = (i++ / members.size) * Math.PI * 2;
        const r = 40 + members.size * 7;
        n.x = sp.x + Math.cos(a) * r;
        n.y = sp.y + Math.sin(a) * r;
      }
      p.setPosVer((x) => x + 1);
    }
    setCollapsed((cc) => { const { [gid]: _drop, ...rest } = cc; return rest; });
  };

  return {
    groups, setGroups, collapsed, setCollapsed, groupVis, setGroupVis, cycleGroupVis,
    createGroup, updateGroup, deleteGroup, setGroupVisibility, collapseGroup, expandGroup,
  };
}

export type GroupsApi = ReturnType<typeof useGroups>;
