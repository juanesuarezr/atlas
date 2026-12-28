import { expect, test } from 'vitest'
import { mergeById } from '../../src/domain/merge.ts'

const base = { a: { v: 1 }, b: { v: 1 } }
const cases: [string, Record<string, { v: number }>, Record<string, { v: number }>, Record<string, { v: number }>][] = [
  ['a trip created in the other tab stays', base, { ...base, c: { v: 1 } }, { ...base, c: { v: 1 } }],
  ['a trip created here stays', { ...base, c: { v: 1 } }, base, { ...base, c: { v: 1 } }],
  ['a deletion here is kept', { a: { v: 1 } }, base, { a: { v: 1 } }],
  ['a deletion there is kept', base, { b: { v: 1 } }, { b: { v: 1 } }],
  ['an edit there beats an old copy here', base, { ...base, a: { v: 2 } }, { ...base, a: { v: 2 } }],
  ['deleted here, edited there: the edit survives', { b: { v: 1 } }, { ...base, a: { v: 2 } }, { ...base, a: { v: 2 } }],
  ['edited here, deleted there: the edit survives', { ...base, a: { v: 3 } }, { b: { v: 1 } }, { ...base, a: { v: 3 } }],
]
test.each(cases)('%s', (_, mine, disk, want) => { expect(mergeById(base, mine, disk)).toEqual({ merged: want, lost: {} }) })
test('changed in both tabs: this one wins and the other copy is handed back', () => {
  expect(mergeById(base, { ...base, a: { v: 2 } }, { ...base, a: { v: 3 } })).toEqual({ merged: { ...base, a: { v: 2 } }, lost: { a: { v: 3 } } })
})
