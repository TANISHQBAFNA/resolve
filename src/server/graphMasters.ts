import type { GraphNode } from "@/core/model";
import { componentKeyOf } from "@/core/query/workspaceMerge";
import type { FigmaMaster } from "./code/scan.ts";
import { includesPack, activeMode, readConfig } from "./mode.ts";
import { resolveGraph } from "./store";

/** Figma masters from the learned graph, so code_scan can link them by name. Empty when nothing is learned. */
export function graphMasters(): Array<FigmaMaster & { nodeId: string }> {
  if (!includesPack(activeMode(), "figma")) return [];
  try {
    const resolved = resolveGraph();
    if (!resolved) return [];
    const fileKey = resolved.graph.fileKey;
    const nodes = resolved.index.getNodesByType("COMPONENT_SET", "MAIN_COMPONENT");
    const anyKey = nodes.some((node) => Boolean(componentKeyOf(node)));
    const include = readConfig().includeUnpublished === true;
    const visible = include ? nodes : nodes.filter((node) => {
      const published = node.metadata?.["published"];
      const state = node.metadata?.["publishState"];
      if (published === false || state === "local-only") return false;
      if (published === true || state === "published") return true;
      return !anyKey || Boolean(componentKeyOf(node));
    });
    return visible.map((node) => {
      const properties: Record<string, string[]> = {};
      for (const v of resolved.index.getVariantsOf(node.id)) for (const [axis, value] of Object.entries(v.variantProperties ?? {})) if (!(properties[axis] ??= []).includes(value)) properties[axis]!.push(value);
      const variants = [...new Set(Object.values(properties).flat())].sort();
      const description = node.description?.trim();
      return { ...componentRef(node), nodeId: node.id, ...(fileKey ? { fileKey } : {}), ...(variants.length ? { variants, properties } : {}), ...(description ? { description } : {}) };
    });
  } catch {
    return [];
  }
}

/** Keep code identifiers separate from the Figma graph node id. */
export function componentRef(node: GraphNode) {
  const canonicalId = node.metadata?.["canonicalId"];
  const id = node.metadata?.["id"];
  return {
    name: node.name,
    ...(typeof canonicalId === "string" && canonicalId ? { canonicalId } : {}),
    ...(typeof id === "string" && id ? { id } : {}),
  };
}
