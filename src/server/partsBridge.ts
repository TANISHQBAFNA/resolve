import type { GraphIndex } from "@/core/query/GraphIndex";
import { screenPartsCard } from "@/core/query/replacements";
import { mdilFacts } from "./code/provider.ts";
import { joinComponent } from "./codeFacts.ts";
import { componentRef } from "./graphMasters.ts";
import { readConfig } from "./mode.ts";

/** Enrich confirmed import twins only. MDIL does not confirm a Figma link. */
export function screenPartsWithFacts(index: GraphIndex, ask: string, cfg = readConfig()) {
  const facts = mdilFacts(cfg);
  if (!facts) return screenPartsCard(index, ask);
  const card = screenPartsCard(index, ask, (node, twin) => {
    const set = node.componentSetId && index.getNode(node.componentSetId);
    const ref = { ...(set && componentRef(set)), ...componentRef(node) };
    const component = joinComponent(facts.components, {
      ...ref, name: twin.angular?.selector ?? (set || node).name,
    });
    if (!component) return undefined;
    const { canonicalId, id, tag, deprecated } = component;
    return { canonicalId, id, tag, deprecated };
  });
  return { ...card, scope: facts.scope, library: facts.library, warnings: facts.library.warnings };
}
