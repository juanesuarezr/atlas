import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { INTERESTS } from '../../src/domain/types.ts'
import { countryName, EXAMPLES } from '../../src/domain/planner.ts'
import { cities, places } from '../../src/domain/world.ts'
import { setLang, t, tError } from '../../src/web/i18n.ts'
import es from '../../src/web/es.ts'
import { interfaceStrings } from './strings.ts'

const root = new URL('../..', import.meta.url).pathname
test('every interface text has a Spanish translation', () => {
  const needed = new Set([...interfaceStrings(root), ...INTERESTS, ...EXAMPLES.map((e) => e.name), ...cities.map((c) => countryName(c.cc)), ...places.map((p) => p.category)])
  expect([...needed].filter((s) => !(s in es)).sort()).toEqual([])
})
test('translations keep every parameter', () => {
  const params = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join()
  expect(Object.entries(es).filter(([k, v]) => params(k) !== params(v)).map(([k]) => k)).toEqual([])
})
test('no em dash anywhere in the project', () => {
  const files = execSync('git ls-files -co --exclude-standard', { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => /\.(ts|tsx|css|html|md|json|js|svg|webmanifest)$/.test(f) && !/^data\/\w+\.json$|package-lock/.test(f))
  expect(files.filter((f) => readFileSync(root + f, 'utf8').includes(String.fromCharCode(0x2014)))).toEqual([])
})
test('one of something is singular, and rule messages are translated', () => {
  setLang('es')
  expect(t('{n} nights', { n: 1 })).toBe('1 noche')
  expect(tError('Tokyo is locked')).toBe('Tokyo está fijado')
  expect(tError('No plausible connection between Tokyo and Lima')).toBe('No hay una conexión razonable entre Tokyo y Lima')
  setLang('en')
  expect(t('{n} activities', { n: 1 })).toBe('1 activity')
  expect(t('{n} nights', { n: 2 })).toBe('2 nights')
})
