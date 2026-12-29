// The heavy half of the data: every attraction and restaurant. The server and the tests load it at once, the page after it can already be used.
import placesJson from '../../data/places.json' with { type: 'json' }
import restaurantsJson from '../../data/restaurants.json' with { type: 'json' }
import type { Place, Restaurant } from './types.ts'
import { placeById, places, restaurantById, restaurants } from './world.ts'

if (!places.length) {
  for (const p of placesJson as Place[]) { places.push(p); placeById.set(p.id, p) }
  for (const r of restaurantsJson as Restaurant[]) { restaurants.push(r); restaurantById.set(r.id, r) }
}
