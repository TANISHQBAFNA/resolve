import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { codeFactsProvider, joinComponent, type ComponentFact, type MdilFacts, type ProviderConfig } from "../codeFacts.ts";
import type { ResolveConfig } from "../mode.ts";
import type { CodeCatalog } from "./scan.ts";
import { normHex } from "./css.ts";
import { blockOf, pickComponents } from "./pick.ts";

export function usesMdil(cfg: ProviderConfig) {
  return cfg.provider === "mdil" || (cfg.provider !== "standalone" && cfg.mdil !== undefined);
}

export function mdilFacts(cfg: ResolveConfig): MdilFacts | undefined {
  return codeFactsProvider(dirname(cfg.storeDir), cfg, () => undefined).read();
}

/** A snippet Resolve's own check would reject is not a suggestion: the component is deprecated, or the example uses a deprecated class. */
function starter(component: ComponentFact, { deprecatedClasses = {}, deprecationConditions = {} }: MdilFacts["library"]) {
  const gone = (cls: string) => deprecatedClasses[cls] && !deprecationConditions[cls];
  const classes = [...(component.markup ?? "").matchAll(/\bclass="([^"]*)"/g)].flatMap(m => m[1]!.split(/\s+/));
  return (component.deprecated && !deprecationConditions[component.tag]) || gone(component.tag) || classes.some(gone) ? "" : component.markup ?? "";
}

/** The library facts a reply carries. The class lists are the check's input, thousands long: never sent to the AI. */
export function libraryInfo({ classes: _classes, deprecatedClasses: _deprecated, deprecationConditions: _when, ...library }: MdilFacts["library"]) {
  return library;
}

/** What a page must link. MDIL does not know the project's stylesheet, so the config says, and the AI is told. */
export function linkAdvice(cfg: ResolveConfig) {
  if (!cfg.cssEntry) return "No cssEntry is set: copy the stylesheet <link> tags from an existing screen, and set cssEntry in .resolve/config.json.";
  const root = cfg.repoPath ?? dirname(cfg.storeDir);
  return `Link ${cfg.cssEntry} (relative to ${root}). A page saved outside that folder also needs <base href="${pathToFileURL(root).href}/">.`;
}

export function freshness(facts: MdilFacts) {
  const warnings = [...facts.library.warnings];
  for (const change of facts.library.breakingChanges ?? []) warnings.push(`Breaking change in ${change.version}: ${change.text}`);
  if (facts.stale.length) warnings.push(`Stale MDIL facts: ${facts.stale.join(", ")}. Run mdil refresh before relying on these results.`);
  return { warnings, stale: facts.stale };
}

// Select only explicit modes. Neither source order nor a media query establishes
// which of two conflicting client palettes is active on a prototype.
function palette(facts: MdilFacts, theme?: string) {
  const tokens = { ...facts.tokens };
  const ambiguous: string[] = [];
  for (const [name, rows] of Object.entries(facts.tokenModes ?? {})) {
    const active = rows.filter(row => !row.when);
    const selected = theme && active.find(row => row.mode === theme || row.mode === `data-theme="${theme}"`);
    if (selected) {
      tokens[name] = selected;
      continue;
    }
    const clientModes = active.filter(row => row.client && row.client === facts.scope.client);
    const competing = clientModes.length ? clientModes : active.filter(row => row.mode.startsWith("data-theme="));
    if (new Set(competing.map(row => row.value)).size > 1 || (!tokens[name] && rows.length)) {
      delete tokens[name];
      ambiguous.push(name);
    }
  }
  return { tokens, ambiguous };
}

export function projectTokens(facts: MdilFacts, theme?: string) {
  const { tokens, ambiguous } = palette(facts, theme);
  const colors: Record<string, string> = {};
  const fonts: Record<string, string> = {};
  for (const [name, token] of Object.entries(tokens)) {
    const color = normHex(token.value);
    if (color) colors[name] = color;
    if (/(?:^|-)(?:font-family|typeface|font-stack|font-(?:sans|serif|mono|body|heading|display|primary|secondary))(?:-|$)/i.test(name)
      && !/(?:^|-)(?:size|weight|style|height|spacing)(?:-|$)/i.test(name) && !/^[\d.#]/.test(token.value.trim())) fonts[name] = token.value;
  }
  return { names: Object.keys(tokens), colors, fonts, ambiguous, resolved: tokens };
}

// Project facts onto the existing matcher/checker for this request only.
export function providerCatalog(cfg: ResolveConfig, scan: () => CodeCatalog): CodeCatalog {
  const provider = codeFactsProvider(dirname(cfg.storeDir), cfg, scan);
  if (provider.kind === "standalone") return provider.read();
  const facts = provider.read();
  const gone = facts.library.deprecatedClasses ?? {};
  const live = (classes: string[]) => classes.filter(cls => !gone[cls] || facts.library.deprecationConditions?.[cls]);
  return {
    version: 1, builtAt: "", facts, repoPath: cfg.repoPath ?? dirname(cfg.storeDir),
    cssFiles: [], globalClasses: live(facts.library.classes ?? []), tokens: projectTokens(facts, cfg.theme),
    deprecated: Object.fromEntries([
      ...facts.components.filter(c => c.deprecated).map(c => [c.tag, { in: facts.library.key, note: `${c.tag} is deprecated.` }]),
      ...Object.entries(gone).map(([cls, note]) => [`.${cls}`, { in: facts.library.key, note }]),
    ]),
    components: facts.components.map(c => {
      const rules = facts.guidelines.filter(g => [c.tag, c.id, c.canonicalId].includes(String(g.component ?? g.tag ?? g.canonicalId)))
        .map(g => String(g.text ?? g.rule ?? g.description ?? "")).filter(Boolean);
      const modifiers = live((c.allowedValues?.modifier ?? []).map(value => `${c.tag}--${value}`));
      return {
        name: c.tag, kind: c.canonicalId.includes(".recipe.") ? "recipe" : "block",
        component: c, description: c.description || c.tag, rules,
        variants: Object.values(c.allowedValues ?? {}).flat().filter(value => !gone[`${c.tag}--${value}`]),
        ...(c.folder ? { aliases: [c.folder] } : {}),
        ...(c.deprecated ? { status: "deprecated" } : {}),
        code: {
          roots: [c.tag], primary: c.tag, modifiers: { [c.tag]: modifiers }, elements: live(c.elements ?? []), states: [],
          deprecated: [...(c.deprecated ? [c.tag] : []), ...Object.keys(gone).filter(cls => cls !== c.tag && (cls.startsWith(`${c.tag}--`) || cls.startsWith(`${c.tag}__`)))], markup: starter(c, facts.library), cssFile: cfg.cssEntry ?? "", cssFiles: [],
          tokens: c.tokens, usedIn: c.usageSummary?.instances ?? 0,
        },
      };
    }),
  };
}

const slug = (text: string) => text.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A readable name ("Data Table", "button") resolves when it names one block; anything looser comes back as suggestions. */
function byAlias(cfg: ResolveConfig, facts: MdilFacts, name: string): { component?: ComponentFact; close: string[] } {
  const key = slug(name);
  if (!key) return { close: [] };
  const catalog = providerCatalog(cfg, () => { throw new Error("Configure requires the MDIL provider."); });
  const prefix = facts.components[0]?.tag.split("-")[0] + "-";
  const shared = facts.components.length > 1 && facts.components.every(c => c.tag.startsWith(prefix));
  const named = (c: ComponentFact) => [c.tag, c.folder ?? "", shared ? c.tag.slice(prefix.length) : ""].some(n => n && slug(n) === key);
  const hits = [...new Set(catalog.components.filter(e => e.component && named(e.component)).map(e => slug(e.name) === key ? e : blockOf(catalog, e)))];
  if (hits.length === 1) return { component: hits[0]!.component, close: [] };
  return { close: hits.length ? hits.slice(0, 5).map(e => e.name) : pickComponents(catalog, key.replace(/-/g, " "), 5).components.filter(c => !c.status && Array.isArray(c.matched) && c.matched.some(m => /^(name|alias):/.test(m))).slice(0, 3).map(c => c.name) };
}

export function configure(cfg: ResolveConfig, name: string) {
  const facts = mdilFacts(cfg);
  if (!facts) throw new Error("Configure requires the MDIL provider.");
  const exact = joinComponent(facts.components, { canonicalId: name, id: name, name });
  const { component, close } = exact ? { component: exact, close: [] } : byAlias(cfg, facts, name);
  const context = { scope: facts.scope, library: libraryInfo(facts.library), link: linkAdvice(cfg), ...freshness(facts) };
  if (!component) return close.length ? { ...context, message: `No exact match for "${name}". Close matches: ${close.join(", ")}.`, closeMatches: close } : { ...context, message: "No match" };
  const active = palette(facts, cfg.theme);
  const tokens = Object.fromEntries(component.tokens.map(token => [token, active.tokens[token] ?? "unknown"]));
  const tokenModes = Object.fromEntries(component.tokens.filter(name => facts.tokenModes?.[name]).map(name => [name, facts.tokenModes![name]]));
  const unresolved = component.tokens.filter(name => active.ambiguous.includes(name));
  if (unresolved.length) context.warnings.push(`Unresolved token mode: ${unresolved.join(", ")}. Specify a theme or inspect tokenModes.`);
  const avoid = Object.entries(facts.library.deprecatedClasses ?? {})
    .filter(([cls]) => cls === component.tag || cls.startsWith(`${component.tag}--`) || cls.startsWith(`${component.tag}__`));
  const when = Object.fromEntries(avoid.flatMap(([cls]) => facts.library.deprecationConditions?.[cls] ? [[cls, facts.library.deprecationConditions[cls]]] : []));
  return { ...context, ...(exact ? {} : { matchedFrom: name }), component: { ...component, markup: starter(component, facts.library) || undefined }, ...(avoid.length ? { avoid: Object.fromEntries(avoid) } : {}), ...(Object.keys(when).length ? { avoidWhen: when } : {}), tokens, ...(Object.keys(tokenModes).length ? { tokenModes } : {}), unverified: "unknown" };
}
