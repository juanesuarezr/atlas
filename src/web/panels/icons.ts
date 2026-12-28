import { Bus, Car, Plane, Ship, TrainFront } from 'lucide-react'
import type { Mode } from '../../domain/types.ts'

export const MODE_ICON = { train: TrainFront, bus: Bus, drive: Car, flight: Plane, ferry: Ship } as const
export const MODE_NAME: Record<Mode, string> = { train: 'Train', bus: 'Bus', drive: 'Car', flight: 'Flight', ferry: 'Ferry' }
