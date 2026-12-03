/**
 * The hotel's four floors and twelve rooms: one source of truth for the
 * elevator panel copy, corridor signage, door plaques and room routing, so a
 * door can never say 202 and open 201.
 */

export type FloorNo = 1 | 2 | 3 | 4;
export type RoomSlot = 1 | 2 | 3;

export interface RoomDef {
  /** 101..403: floor * 100 + slot. */
  number: number;
  slot: RoomSlot;
  name: string;
  /** One line shown on the corridor directory and at the head of the room. */
  purpose: string;
}

export interface FloorDef {
  no: FloorNo;
  name: string;
  /** Short atmospheric line shown on the elevator panel. */
  quote: string;
  /** Plain description of what can be done here. */
  purpose: string;
  /** How strongly this floor's final haunted state alters its lighting (0..1). */
  haunt: number;
  /** One restrained arrival line; local speech is optional, captions are always available. */
  voice: { id: string; text: string; asset?: string };
  rooms: [RoomDef, RoomDef, RoomDef];
}

const r = (floor: number, slot: RoomSlot, name: string, purpose: string): RoomDef => ({
  number: floor * 100 + slot,
  slot,
  name,
  purpose,
});

export const FLOORS: Record<FloorNo, FloorDef> = {
  1: {
    no: 1,
    name: 'The Archive',
    quote: 'Every intention begins somewhere. Leave yours in the keeping of the hotel.',
    purpose: 'Check in and preserve new ideas, plans and intentions.',
    haunt: 0.45,
    voice: { id: 'floor-1', text: 'Every intention begins somewhere. Some are left here longer than expected.' },
    rooms: [
      r(1, 1, 'The Check-in Chamber', 'Entrust something new to the hotel.'),
      r(1, 2, 'The Registry of Intentions', 'Everything entrusted, in one ledger.'),
      r(1, 3, 'The Cabinet of Reasons', 'Why each thing was kept.'),
    ],
  },
  2: {
    no: 2,
    name: 'The Forgotten',
    quote: 'Some things wait quietly, long after their names have slipped from memory.',
    purpose: 'Rediscover forgotten intentions, waiting entries and letters from the hotel.',
    haunt: 0.6,
    voice: { id: 'floor-2', text: 'Some things wait quietly, long after their names have slipped from memory.' },
    rooms: [
      r(2, 1, 'The Waiting Room', 'What has been waiting, and for how long.'),
      r(2, 2, 'The Letter Room', 'Letters from the hotel, when a return is due.'),
      r(2, 3, 'The Echo Chamber', 'Traces and connections in what you wrote.'),
    ],
  },
  3: {
    no: 3,
    name: 'The Unfinished',
    quote: 'Not every unfinished thing was meant to remain unfinished.',
    purpose: 'Revisit abandoned projects, continue old work and discover possible next steps.',
    haunt: 0.75,
    voice: { id: 'floor-3', text: 'Not every unfinished thing was meant to remain unfinished.' },
    rooms: [
      r(3, 1, 'The Workshop', 'Projects you chose to continue.'),
      r(3, 2, 'The Worktable', 'Pick up where you stopped.'),
      r(3, 3, 'The Blueprint Room', 'Lay out the next possible steps.'),
    ],
  },
  4: {
    no: 4,
    name: 'The Departed',
    quote: 'Some things must be kept. Some must be returned. And some must finally be left behind.',
    purpose: 'Recover, archive and release intentions.',
    haunt: 0.95,
    voice: { id: 'floor-4', text: 'Some things must be kept. Some must be returned. And some must finally be left behind.' },
    rooms: [
      r(4, 1, 'The Room of Release', 'Let an intention go, deliberately.'),
      r(4, 2, 'The Lost and Found', 'Recover what was set aside.'),
      r(4, 3, 'The Final Ledger', 'The record of what was archived and released.'),
    ],
  },
};

export const FLOOR_NUMBERS: FloorNo[] = [1, 2, 3, 4];

export function roomByNumber(n: number): { floor: FloorDef; room: RoomDef } | null {
  const floor = FLOORS[Math.floor(n / 100) as FloorNo];
  if (!floor) return null;
  const room = floor.rooms.find((x) => x.number === n);
  return room ? { floor, room } : null;
}
