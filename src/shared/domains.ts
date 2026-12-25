import type { Order } from './types.ts';

/** User-facing Riftbound domain names for the engine's stable internal ids. */
export const DOMAIN_NAME: Record<Order, string> = {
  kiln: 'Fury', moss: 'Calm', tide: 'Mind', hush: 'Chaos', body: 'Body', order: 'Order', wayfarer: 'Colorless',
};
