// The heavy half of the data: every attraction and restaurant. The server and the tests load it at once, the page once it can already be used.
import placesJson from '../../data/places.json' with { type: 'json' }
import restaurantsJson from '../../data/restaurants.json' with { type: 'json' }
import type { Place, Restaurant } from './types.ts'
import { stock } from './world.ts'

stock(placesJson as Place[], restaurantsJson as Restaurant[])
