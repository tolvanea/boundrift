/** Every tunable rule number. Card numbers live in cards.ts / effects.ts next to the card text. */
export const RULES = {
  deckSize: 30,
  maxCopies: 2,
  maxDeckName: 40,
  maxPlayerName: 20,
  siteCount: 3,
  siteSlots: 4,
  openingHand: 5,
  drawPerRound: 2,
  handMax: 9,
  emberBase: 1,          // embers at dawn = min(round + emberBase, emberMax) + carried
  emberMax: 9,
  emberCarry: 2,
  secondPlayerEmbers: 0, // round 1 only; acting last is already worth as much as acting first
  moveCost: 1,
  lightByRound: [{ from: 1, value: 1 }, { from: 4, value: 2 }, { from: 7, value: 3 }],
  lightToWin: 15,
  lastRound: 10,
  triggerCap: 300,       // safety stop for trigger chains inside one action
} as const;
