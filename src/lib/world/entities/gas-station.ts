import { EnterableBuilding } from './enterable-building'

export class GasStation extends EnterableBuilding {
  protected override world = { world: 'garage' } as const
  protected override exit = 'garageExited' as const
}
