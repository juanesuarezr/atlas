import { useEffect, useState } from 'react'
import { z } from 'zod'
import { isSpot } from '../domain/world.ts'

const GuideItem = z.object({ id: z.string(), type: z.enum(['do', 'eat', 'drink', 'sleep', 'buy']), name: z.string(), text: z.string(), page: z.string(), url: z.url({ protocol: /^https?$/ }).optional().catch(undefined), lat: z.number().optional(), lon: z.number().optional(), price: z.string().optional(), hours: z.string().optional(), edited: z.string().optional(), tour: z.boolean().optional() })
const Guide = z.object({ title: z.string(), revised: z.string(), items: z.array(GuideItem) })
export type GuideItem = z.infer<typeof GuideItem>
export type Guide = z.infer<typeof Guide>

const known = new Map<string, Promise<Guide | null>>()
/** Traveller-written recommendations, one small file per city, fetched when the city is opened. */
export const guideOf = (cityId: string) => {
  if (!known.has(cityId)) known.set(cityId, fetch(isSpot(cityId) ? `/api/guide?city=${encodeURIComponent(cityId)}` : `/guide/${cityId}.json`).then(async (r) => (r.ok ? Guide.nullable().parse(await r.json()) : null)).catch(() => { known.delete(cityId); return null }))
  return known.get(cityId)!
}
/** undefined while loading, null when there is none. */
export function useGuide(cityId: string) {
  const [g, setG] = useState<{ id: string; guide: Guide | null }>()
  useEffect(() => { let on = true; void guideOf(cityId).then((guide) => on && setG({ id: cityId, guide })); return () => { on = false } }, [cityId])
  return g?.id === cityId ? g.guide : undefined
}
export const articleUrl = (page: string) => `https://en.wikivoyage.org/wiki/${encodeURIComponent(page.replaceAll(' ', '_'))}`
