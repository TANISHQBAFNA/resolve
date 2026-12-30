import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ResolveConfig } from "../mode.ts";
import type { CodeCatalog } from "./scan.ts";
import { importChain } from "./scan.ts";
import { colorLiterals, normHex, parseCss, selectorClasses, varRefs } from "./css.ts";
import { parseHtml } from "./html.ts";
import { freshness, projectTokens } from "./provider.ts";
import type { ComponentFact } from "../codeFacts.ts";

export interface Finding {
  severity: "error" | "warn" | "info";
  rule: string;
  line: number;
  count?: number;
  message: string;
  fix?: string;
  fact?: string;
  policy?: string;
  next?: string;
}

export interface CheckResult {
  file: string;
  ok: boolean;
  counts: { error: number; warn: number; info: number };
  classesChecked: number;
  componentsUsed: Record<string, number>;
  /** Classes the page's own (non design-system) stylesheets define, plus configured local prefixes. Not unknown, not verified. */
  localClasses: number;
  localStylesheets: string[];
  missingStylesheets: string[];
  findings: Finding[];
  warnings?: string[];
  stale?: string[];
}

const mdilPolicies: Record<string, string> = {
  "unknown-prop": "Use attributes documented for this component.",
  "invalid-value": "Use a declared attribute value.",
  "unknown-tag": "Use custom elements from the selected library.",
  "unknown-class": "Use catalogued classes.",
  "page-invented-class": "A class styled only by this page is not part of the design system.",
  "ds-not-loaded": "Link the design-system stylesheet.",
  "ds-unverified": "Only locally available stylesheets can be verified.",
  "deprecated-tag": "Use active components only.",
  "deprecated-class": "Use active classes only.",
  "deprecated-when": "Avoid this class in the case its note names.",
  "modifier-without-base": "Apply modifiers alongside their base class.",
  "unknown-token": "Use tokens resolved for this scope or declared locally.",
  "unresolved-mode": "Verify the token in the intended theme.",
  "hardcoded-color": "Use resolved colour tokens instead of literals.",
  "hardcoded-font": "Use typography tokens instead of literal fonts.",
  "stylesheet-missing": "Only locally available stylesheets can be verified.",
  "page-local-classes": "Local styles are outside the selected library.",
};

const globalAttrs = new Set(("accesskey autocapitalize autocorrect autofocus class contenteditable dir draggable enterkeyhint " +
  "exportparts hidden id inert inputmode is itemid itemprop itemref itemscope itemtype lang nonce part popover role " +
  "slot spellcheck style tabindex title translate virtualkeyboardpolicy writingsuggestions").split(" "));

function attributeFindings(component: ComponentFact, attrs: Record<string, string>, line: number): Finding[] {
  const options = component.allowedValues ?? {};
  const names = new Map([...Object.keys(component.props ?? {}), ...Object.keys(options)].map(key => [key.toLowerCase(), key]));
  // Empty metadata is not evidence that the element accepts no attributes.
  if (!names.size) return [];
  const findings: Finding[] = [];
  for (const [name, value] of Object.entries(attrs)) {
    const key = names.get(name);
    if (!key) {
      if (globalAttrs.has(name) || /^(?:aria-|data-|on[a-z]|v-|x-|ng-|[:@.#?[(])/.test(name)) continue;
      findings.push({ rule: "unknown-prop", severity: "error", line,
        message: `<${component.tag}> has no mapped attribute "${name}".`,
        fix: `Remove "${name}" or check resolve configure ${component.tag}.` });
      continue;
    }
    const allowed = Object.hasOwn(options, key) ? options[key] : undefined;
    if (allowed?.length && !/\{\{|\$\{|^\{.*\}$/.test(value) && !allowed.some(v => String(v) === value)) {
      findings.push({ rule: "invalid-value", severity: "error", line,
        message: `<${component.tag}> has ${name}="${value}".`, fix: `Use one of: ${allowed.join(", ")}.` });
    }
  }
  return findings;
}

function explainMdil(f: Finding, library: string): Finding {
  const fact = `${library}: ${f.message}`;
  const policy = mdilPolicies[f.rule] ?? "Use the selected design system.";
  const next = f.fix ?? "Pick a supported replacement with resolve code pick.";
  return { ...f, fact, policy, next, message: `fact: ${fact} policy: ${policy} next: ${next}` };
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = row[0] as number;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = row[j] as number;
      row[j] = Math.min(tmp + 1, (row[j - 1] as number) + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length] as number;
}

const REMOTE = /^(https?:)?\/\/|^data:/i;

const within = (dir: string, file: string) => {
  const path = relative(dir, file);
  return !path.startsWith("..") && !isAbsolute(path);
};

const local = (from: string, path: string) => (/^file:/i.test(path) ? fileURLToPath(path) : resolve(from, path));

/** The folder a page's relative links start from. The browser honours <base href>, so the check does too. */
function baseDir(htmlFile: string, href = ""): string {
  const clean = href.split(/[?#]/)[0] as string;
  if (!clean || REMOTE.test(clean)) return dirname(htmlFile);
  const at = local(dirname(htmlFile), clean);
  return clean.endsWith("/") ? at : dirname(at);
}

function asset(htmlFile: string, repo: string, base: string, href: string, strict: boolean): { path?: string; remote?: boolean } {
  const clean = href.split(/[?#]/)[0] as string;
  if (!clean || REMOTE.test(clean)) return { remote: true };
  const direct = strict ? local(base, clean) : resolve(base, clean);
  if (existsSync(direct)) return { path: direct };
  // Flattened prototypes: ../ds.css may live at the repo root. In MDIL mode a link from outside the repo is just broken.
  if (strict && !within(repo, htmlFile)) return {};
  const rooted = resolve(repo, clean.replace(/^(\.{1,2}\/)+/, "").replace(/^\//, ""));
  return existsSync(rooted) ? { path: rooted } : {};
}

export function checkHtml(catalog: CodeCatalog, cfg: ResolveConfig, fileArg: string): CheckResult {
  const repo = catalog.repoPath;
  const file = isAbsolute(fileArg) ? fileArg : existsSync(resolve(fileArg)) ? resolve(fileArg) : resolve(repo, fileArg);
  if (!existsSync(file)) throw new Error(`HTML file not found: ${fileArg}`);
  const doc = parseHtml(readFileSync(file, "utf8"));

  const { facts } = catalog;
  const tags = new Map(facts?.components.map((component) => [component.tag.toLowerCase(), component]));
  const owner = new Map<string, string>();
  for (const entry of catalog.components) {
    const code = entry.code;
    if (!code) continue;
    for (const cls of [...code.roots, ...code.elements, ...code.states, ...Object.values(code.modifiers).flat()]) if (!owner.has(cls)) owner.set(cls, entry.name);
  }
  const globals = new Set(catalog.globalClasses);
  const dsFiles = new Set(catalog.cssFiles.map((rel) => resolve(repo, rel)));
  const theme = facts?.tokenModes && !cfg.theme && doc.tags.find(t => (t.tag === "html" || t.tag === "body") && t.attrs["data-theme"])?.attrs["data-theme"];
  const palette = facts && theme ? projectTokens(facts, theme) : catalog.tokens;
  const tokenNames = new Set(palette.names);
  const ambiguous = new Set(palette.ambiguous);
  const findings: Finding[] = [];
  const groups = new Map<string, Finding>();
  const add = (f: Finding, key?: string) => {
    const id = key ? `${f.rule}|${key}` : undefined;
    const prev = id ? groups.get(id) : undefined;
    if (prev) prev.count = (prev.count ?? 1) + 1;
    else {
      const finding = facts ? explainMdil(f, facts.library.key) : f;
      findings.push(finding);
      if (id) groups.set(id, finding);
    }
  };

  // Stylesheets the page loads, and what they define.
  const reached = new Set<string>();
  /** Classes the project's own stylesheets define: page-local, allowed. */
  const pageLocal = new Set<string>();
  /** MDIL mode: classes only this page styles (a <style> block, or a sheet written next to a page outside the repo): invented. */
  const pageOnly = new Set<string>();
  /** Every class any loaded stylesheet defines. */
  const styled = new Set<string>();
  const missing: string[] = [];
  /** Links the page itself gets wrong, as opposed to a gap deeper in an @import chain. */
  const broken: string[] = [];
  const sheets: Array<{ css: string; line: number }> = [...doc.styles];
  const localSheets = new Set<string>();
  // Follow a stylesheet and its @import chain; classes from files outside the design system become page-local.
  const follow = (entry: string) => {
    const chain = importChain(entry);
    const own = !facts || within(repo, file) || within(repo, entry) ? pageLocal : pageOnly;
    for (const f of chain.files) {
      reached.add(f);
      if (dsFiles.has(f)) continue;
      const classes = parseCss(readFileSync(f, "utf8")).rules.flatMap((rule) => selectorClasses(rule.selector));
      for (const cls of classes) styled.add(cls);
      localSheets.add(relative(dirname(file), f).split("\\").join("/"));
      for (const cls of classes) own.add(cls);
    }
    for (const gone of chain.missing) missing.push(relative(dirname(file), gone).split("\\").join("/"));
  };
  const base = facts ? baseDir(file, doc.tags.find((t) => t.tag === "base")?.attrs["href"]) : dirname(file);
  for (const href of doc.links) {
    const found = asset(file, repo, base, href, Boolean(facts));
    if (found.remote) continue;
    if (found.path) follow(found.path);
    else broken.push(href);
  }
  for (const sheet of doc.styles) {
    const css = parseCss(sheet.css);
    for (const rule of css.rules) for (const cls of selectorClasses(rule.selector)) (facts ? pageOnly : pageLocal).add(cls);
    for (const spec of css.imports) {
      const found = asset(file, repo, base, spec, Boolean(facts));
      if (found.path) follow(found.path);
      else if (!found.remote) broken.push(spec);
    }
  }
  missing.push(...broken);
  const declared = new Set<string>();
  for (const f of reached) if (!dsFiles.has(f)) for (const rule of parseCss(readFileSync(f, "utf8")).rules) for (const d of rule.decls) if (d.prop.startsWith("--")) declared.add(d.prop);
  for (const sheet of sheets) for (const rule of parseCss(sheet.css).rules) for (const d of rule.decls) if (d.prop.startsWith("--")) declared.add(d.prop);

  const entryAbs = !facts && catalog.cssEntry ? resolve(repo, catalog.cssEntry) : undefined;
  if (entryAbs && !reached.has(entryAbs)) {
    add(missing.length
      ? { severity: "info", rule: "ds-unverified", line: 1, message: `Design system not confirmed: ${missing.join(", ")} not found locally.` }
      : { severity: "warn", rule: "ds-not-loaded", line: 1, message: `No linked stylesheet reaches ${catalog.cssEntry}.`, fix: `Link a stylesheet that imports ${catalog.cssEntry}.` });
  }
  const themeAbs = !facts && catalog.theme?.file ? resolve(repo, catalog.theme.file) : undefined;
  if (themeAbs && !reached.has(themeAbs)) add({ severity: "warn", rule: "theme-not-loaded", line: 1, message: `Theme ${catalog.theme?.file} is not linked.`, fix: `<link rel="stylesheet" href="…/${catalog.theme?.file}"> after the design system.` });
  if (!facts && catalog.theme?.name && !doc.tags.some((t) => t.attrs["data-theme"] === catalog.theme?.name)) add({ severity: "info", rule: "theme-attribute", line: 1, message: `No element sets data-theme="${catalog.theme.name}".` });

  // Classes.
  const used: Record<string, number> = {};
  const localSeen = new Set<string>();
  let checked = 0;
  const dsUsed = new Set<string>();
  const looseSeverity = missing.length && !facts ? "warn" : "error";
  const conditions = facts?.library.deprecationConditions ?? {};
  const limited = (cls: string, line: number, note = "") => add({ severity: "warn", rule: "deprecated-when", line, message: `.${cls} is conditionally deprecated (${conditions[cls]}).${note ? ` ${note}` : ""}`, fix: "If that case applies here, use the replacement the note names. Otherwise keep it." }, cls);
  for (const tag of doc.tags) {
    if (facts && tag.tag.includes("-")) {
      const component = tags.get(tag.tag);
      if (!component) add({ severity: "error", rule: "unknown-tag", line: tag.line, message: `<${tag.tag}> is not in the selected library.` }, tag.tag);
      else if (component.deprecated && conditions[component.tag]) limited(component.tag, tag.line);
      else if (component.deprecated) add({ severity: "error", rule: "deprecated-tag", line: tag.line, message: `<${tag.tag}> is deprecated.` }, tag.tag);
      else used[component.tag] = (used[component.tag] ?? 0) + 1;
      if (component) for (const finding of attributeFindings(component, tag.attrs, tag.line)) add(finding);
    }
    const all = [...tag.classes, ...tag.dynamicClasses];
    for (const cls of all) {
      if (cls.startsWith("js-")) continue;
      checked += 1;
      const own = owner.get(cls);
      const dep = catalog.deprecated[`.${cls}`];
      if (conditions[cls] || (own && conditions[own])) { limited(conditions[cls] ? cls : own!, tag.line, dep?.note); if (own) used[own] = (used[own] ?? 0) + 1; }
      else if (facts && own && tags.get(own.toLowerCase())?.deprecated) add({ severity: "error", rule: "deprecated-class", line: tag.line, message: `.${cls} belongs to deprecated component ${own}.`, fix: "Pick an active component with resolve code pick." }, cls);
      else if (dep) add({ severity: "error", rule: "deprecated-class", line: tag.line, message: `.${cls} is deprecated: ${dep.note}`, fix: "Use the replacement the note names, or pick another component." }, cls);
      else if (own) { used[own] = (used[own] ?? 0) + 1; dsUsed.add(cls); }
      else if (globals.has(cls)) { dsUsed.add(cls); continue; }
      else if (pageLocal.has(cls) || cfg.localPrefixes.some((p) => cls.startsWith(p))) localSeen.add(cls);
      else if (pageOnly.has(cls)) add({ severity: looseSeverity, rule: "page-invented-class", line: tag.line, message: `.${cls} is styled only by this page and is not in the design system.`, fix: "Use a design-system component. If none fits, say so." }, cls);
      else {
        const dash = cls.indexOf("--");
        const base = dash > 0 ? cls.slice(0, dash) : "";
        const siblings = base ? [...owner.keys()].filter((c) => c.startsWith(`${base}--`)).slice(0, 8) : [];
        const near = siblings.length ? siblings : [...owner.keys(), ...globals].filter((c) => Math.abs(c.length - cls.length) <= 3 && distance(c, cls) <= Math.max(2, Math.floor(cls.length / 4))).slice(0, 3);
        add({ severity: looseSeverity, rule: "unknown-class", line: tag.line, message: `.${cls} is not in the design system.`, ...(near.length ? { fix: `Did you mean ${near.map((c) => `.${c}`).join(", ")}?` } : { fix: facts ? "Pick a real component with resolve code pick." : "Pick a real component with resolve code pick, or define it as a page-local class." }) }, cls);
      }
      const dash = cls.indexOf("--");
      if (dash > 0 && owner.has(cls.slice(0, dash)) && !all.includes(cls.slice(0, dash))) add({ severity: "warn", rule: "modifier-without-base", line: tag.line, message: `.${cls} is used without .${cls.slice(0, dash)} on the same element.`, fix: `Add class "${cls.slice(0, dash)}".` }, cls);
    }
  }

  // MDIL mode: is the design system actually loaded? A page that only names its classes renders unstyled.
  // An MDIL pin does not say which stylesheet that is, so cssEntry in the config does.
  const wanted = cfg.cssEntry;
  const fullPage = doc.tags.some((t) => t.tag === "html" || t.tag === "head");
  // A redirect stub renders nothing, so there is nothing to style.
  const renders = doc.tags.some((t) => !/^(html|head|body|meta|title|base|link|script|style)$/.test(t.tag));
  const unloaded = !facts || !renders ? false : wanted
    ? !reached.has(resolve(repo, wanted)) && `No linked stylesheet reaches ${wanted}.`
    : fullPage && (!reached.size || (dsUsed.size > 0 && ![...dsUsed].some((cls) => styled.has(cls))))
      && "No linked stylesheet defines the design-system classes on this page.";
  if (unloaded) {
    // Without a configured entry, a remote stylesheet (not a font) may be the design system: unknown, not a failure.
    const unknown = !wanted && doc.links.some((href) => REMOTE.test(href) && !/fonts?\./i.test(href));
    add(broken.length
      ? { severity: "info", rule: "ds-unverified", line: 1, message: `Design system not confirmed: ${missing.join(", ")} not found locally.` }
      : { severity: !unknown ? "error" : "warn", rule: "ds-not-loaded", line: 1, message: unloaded, fix: wanted ? `Link a stylesheet that is or imports ${wanted}.` : "Link the design-system stylesheet." });
  }

  // Colours, fonts and tokens in inline styles and <style> blocks.
  const byHex = new Map<string, string[]>();
  for (const name of Object.keys(palette.colors).sort()) {
    const hex = normHex(palette.colors[name]);
    if (!hex) continue;
    const names = byHex.get(hex);
    if (names) names.push(name);
    else byHex.set(hex, [name]);
  }
  const fontToken = Object.keys(palette.fonts)[0];
  const scan = (css: string, line: number) => {
    for (const rule of parseCss(css.includes("{") ? css : `x{${css}}`).rules) {
      for (const { prop, value } of rule.decls) {
        for (const lit of colorLiterals(value)) {
          const matches = byHex.get(normHex(lit) ?? "") ?? [];
          const resolved = facts && matches.length
            ? ` ${matches.join(", ")} ${matches.length === 1 ? "resolves" : "resolve"} to ${(palette.resolved ?? facts.tokens)[matches[0]].value} for ${facts.scope.client ?? facts.scope.project}.` : "";
          const fix = matches.length > 1 ? `Choose by role: ${matches.map(name => `var(${name})`).join(" or ")}.`
            : matches.length ? `Use var(${matches[0]}).` : "Use a colour token from the design system.";
          add({ severity: facts ? "error" : "warn", rule: "hardcoded-color", line, message: `${prop}: ${lit} is a literal colour.${resolved}`, fix }, lit.toLowerCase());
        }
        if (/^font-family$/i.test(prop) && !/var\(/.test(value)) add({ severity: "warn", rule: "hardcoded-font", line, message: `font-family: ${value.slice(0, 40)} is hardcoded.`, ...(fontToken ? { fix: `Use var(${fontToken}).` } : {}) }, value);
        for (const ref of varRefs(value)) {
          if (tokenNames.has(ref) || declared.has(ref)) continue;
          if (ambiguous.has(ref)) add({ severity: "warn", rule: "unresolved-mode", line, message: `${ref} has no unambiguous active value.`, fix: "Set a theme or inspect tokenModes." }, ref);
          else add({ severity: "error", rule: "unknown-token", line, message: `var(${ref}) is not a design token.`, ...(facts && { fix: "Choose a token from the resolved client palette." }) }, ref);
        }
      }
    }
  };
  for (const tag of doc.tags) if (tag.attrs["style"]) scan(tag.attrs["style"], tag.line);
  for (const sheet of doc.styles) scan(sheet.css, sheet.line);

  if (missing.length && facts) add({ severity: broken.length ? "error" : "info", rule: "stylesheet-missing", line: 1, message: `Not found locally: ${missing.join(", ")}.`, fix: `Check the path. A page saved outside ${repo} needs <base href> or a path that reaches it.` });
  else if (missing.length) add({ severity: "info", rule: "stylesheet-missing", line: 1, message: `Not found locally: ${missing.join(", ")}. Unknown classes are warnings because they may live there.` });
  if (localSeen.size) {
    add({ severity: "info", rule: "page-local-classes", line: 1, message: `${localSeen.size} project-local classes${localSheets.size ? ` from ${[...localSheets].slice(0, 3).join(", ")}` : ""} (not design system, not verified): ${[...localSeen].slice(0, 8).map((c) => `.${c}`).join(" ")}${localSeen.size > 8 ? " …" : ""}.`, fix: "Keep page-local classes to layout only; use design-system components for anything visual." });
  }
  const order = { error: 0, warn: 1, info: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || a.line - b.line);
  const counts = { error: 0, warn: 0, info: 0 };
  for (const f of findings) counts[f.severity] += 1;
  return { file, ok: counts.error === 0, counts, classesChecked: checked, componentsUsed: used, localClasses: localSeen.size, localStylesheets: [...localSheets].sort(), missingStylesheets: [...new Set(missing)], findings, ...(facts && freshness(facts)) };
}
