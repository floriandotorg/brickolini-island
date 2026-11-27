export type RotundaPortal = 'door' | 'elevator'

let rotundaArrival: RotundaPortal | null = null
let deckArrival = false

export const arriveThrough = (portal: RotundaPortal | null): void => {
  rotundaArrival = portal
}

export const takeRotundaArrival = (): RotundaPortal | null => {
  const portal = rotundaArrival
  rotundaArrival = null
  return portal
}

export const arriveOnDeck = (): void => {
  deckArrival = true
}

export const takeDeckArrival = (): boolean => {
  const arrival = deckArrival
  deckArrival = false
  return arrival
}
