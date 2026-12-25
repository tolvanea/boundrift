/** Every tunable rule number. Card numbers live in cards.ts / effects.ts next to the card text. */
export const RULES = {
  deckMin: 40,           // companion included
  deckMax: 60,           // ours: keeps messages and storage small
  maxCopies: 3,
  wicks: 12,
  deckSites: 3,
  siteCount: 2,
  maxDeckName: 40,
  maxPlayerName: 20,
  openingHand: 4,
  mulliganMax: 2,
  drawPerTurn: 1,
  kindlePerTurn: 2,
  secondPlayerWicks: 1,  // extra, first turn only
  buryGlints: 1,
  eagerEmbers: 1,
  eagerGlints: 1,
  takeLight: 1,
  holdLight: 1,
  lightToWin: 8,
  triggerCap: 300,       // safety stop for trigger chains inside one action
} as const;
