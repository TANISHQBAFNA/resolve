import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'

export interface MdilScope {
  home?: string
  client?: string
  project?: string
}

export interface ProviderConfig {
  provider?: 'auto' | 'standalone' | 'mdil'
  mdil?: MdilScope & { cli?: string; snapshot?: string }
}

export interface ComponentFact {
  id: string
  canonicalId: string
  lib: string
  tag: string
  ver: string
  description?: string
  markup?: string
  markupLanguage?: 'html' | 'tsx'
  slots?: string[]
  events?: string[]
  /** CSS libraries: the component's `__element` classes, and its source folder's name when it differs from the tag. */
  elements?: string[]
  folder?: string
  props: Record<string, Record<string, unknown>>
  defaults: Record<string, unknown>
  allowedValues: Record<string, string[]>
  deprecated: boolean
  tokens: string[]
  usageSummary: { instances: number; handBuilt: number }
}

export interface MdilFacts {
  schemaVersion: '1'
  scope: { client: string | null; project: string | null; isolation: 'walled' }
  library: { key: string; name: string; version: string; decidingLayer: string; why: string; warnings: string[]; breakingChanges?: { version: string; text: string }[]; deprecatedClasses?: Record<string, string>; deprecationConditions?: Record<string, string>; classes?: string[] }
  components: ComponentFact[]
  tokens: Record<string, { value: string; mode: string; source: string }>
  tokenModes?: Record<string, { value: string; mode: string; source: string; client?: string | null; when?: string }[]>
  recipes: { id: string; name: string; order: string[]; parts: string[]; inside: string }[]
  guidelines: Record<string, unknown>[]
  stale: string[]
}

export interface CodeFactsProvider<T> {
  readonly kind: 'standalone' | 'mdil'
  read(): T
}

export class StandaloneProvider<T> implements CodeFactsProvider<T> {
  readonly kind = 'standalone'
  readonly read: () => T
  constructor(scan: () => T) { this.read = scan }
}

function validate(raw: string, scope: MdilScope): MdilFacts {
  const data = JSON.parse(raw)
  if (data?.schemaVersion !== '1') throw new Error('Expected MDIL schemaVersion "1".')
  if (data.scope?.isolation !== 'walled' || data.scope.project !== (scope.project ?? null)
    || (scope.client !== undefined && data.scope.client !== scope.client)
    || (data.scope.client !== null && typeof data.scope.client !== 'string')) {
    throw new Error('MDIL returned a different scope or isolation mode.')
  }
  if (!Array.isArray(data.library?.warnings) || !Array.isArray(data.components)
    || !data.tokens || typeof data.tokens !== 'object' || Array.isArray(data.tokens)
    || !Array.isArray(data.recipes) || !Array.isArray(data.guidelines) || !Array.isArray(data.stale)) {
    throw new Error('Incomplete MDIL export.')
  }
  return data
}

const exportsByScope = new Map<string, { stamp: string; facts: MdilFacts }>()
const requireLocal = createRequire(import.meta.url)

function stamp(file: string) {
  const s = statSync(file, { bigint: true, throwIfNoEntry: false })
  return s ? `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}` : null
}

// The trusted MDIL installation owns dependency discovery. A legacy CLI or
// unreadable stamp disables reuse; the actual export remains authoritative.
function freshnessKey(source: string, snapshot: boolean, home?: string) {
  try {
    const file = stamp(source)
    if (!file || snapshot) return file
    const helper = resolve(dirname(source), 'exportStamp.mjs')
    const version = stamp(helper)
    if (!version) return null
    const key = requireLocal(helper).exportStamp(home)
    return typeof key === 'string' && key ? `${file}:${version}:${key}` : null
  } catch { return null }
}

function freezeFacts(value: unknown) {
  if (value && typeof value === 'object') {
    Object.freeze(value)
    for (const child of Object.values(value)) freezeFacts(child)
  }
}

export class MdilProvider implements CodeFactsProvider<MdilFacts> {
  readonly kind = 'mdil'
  private readonly source: NonNullable<ProviderConfig['mdil']>
  private readonly root: string

  constructor(root: string, source: NonNullable<ProviderConfig['mdil']>) {
    if (Boolean(source.cli) === Boolean(source.snapshot)) throw new Error('Set exactly one of mdil.cli or mdil.snapshot.')
    this.source = { ...source }
    this.root = resolve(root)
  }

  private path(value: string) {
    return value.startsWith('~/') ? resolve(homedir(), value.slice(2)) : resolve(this.root, value)
  }

  read(scope: MdilScope = this.source): MdilFacts {
    const { client, project } = scope
    if (!client && !project) throw new Error('Set mdil.client or mdil.project for walled reads.')
    for (const id of [client, project]) {
      if (id !== undefined && (typeof id !== 'string' || !id.trim() || id.startsWith('-'))) throw new Error('Invalid MDIL scope.')
    }
    const dir = scope.home ?? this.source.home ?? process.env.MDIL_HOME
    const home = dir ? this.path(dir) : undefined
    const source = this.path(this.source.snapshot || this.source.cli!)
    const key = JSON.stringify([this.root, !!this.source.snapshot, source, homedir(), tmpdir(), home, client, project])
    const before = freshnessKey(source, !!this.source.snapshot, home)
    const cached = exportsByScope.get(key)
    if (cached) {
      exportsByScope.delete(key)
      if (before && cached.stamp === before) {
        exportsByScope.set(key, cached)
        return cached.facts
      }
    }
    let raw: string
    if (this.source.snapshot) {
      raw = readFileSync(source, 'utf8')
    } else {
      const args = [source, 'export']
      if (home) args.push('--home', home)
      if (client) args.push('--client', client)
      if (project) args.push('--project', project)
      raw = execFileSync(process.execPath, args, {
        cwd: this.root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120_000,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    }
    const facts = validate(raw, scope)
    freezeFacts(facts)
    if (before && raw.length <= 8 * 1024 * 1024 && freshnessKey(source, !!this.source.snapshot, home) === before) {
      if (exportsByScope.size >= 8) exportsByScope.delete(exportsByScope.keys().next().value!)
      exportsByScope.set(key, { stamp: before, facts })
    }
    return facts
  }
}

export function codeFactsProvider<T>(root: string, config: ProviderConfig, scan: () => T) {
  const provider = config.provider ?? 'auto'
  if (provider === 'standalone' || (provider === 'auto' && config.mdil === undefined)) return new StandaloneProvider(scan)
  if (provider !== 'auto' && provider !== 'mdil') throw new Error('Invalid code facts provider.')
  return new MdilProvider(root, config.mdil ?? {})
}

export function joinComponent(components: ComponentFact[], ref: { canonicalId?: string; id?: string; name?: string }) {
  for (const [field, value] of [['canonicalId', ref.canonicalId], ['id', ref.id], ['tag', ref.name]] as const) {
    if (!value) continue
    const hits = components.filter(component => component[field] === value)
    if (hits.length) return hits.length === 1 ? hits[0] : undefined
  }
  return undefined
}
