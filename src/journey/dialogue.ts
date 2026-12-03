/**
 * Concierge dialogue: a small branching script shown in the red terminal-like
 * overlay once the bell is rung. Deliberately simple (no external data file,
 * no state machine library) since the script is short and linear with a
 * couple of branches.
 */
export interface DialogueOption {
  label: string;
  next: string | null; // id of the next node, or null to end the conversation
  /** Marks the option that should hand off to the elevator sequence once
   * the conversation closes, distinguishing "Thank you." (which proceeds)
   * from other conversation-ending replies (which just close the dialogue). */
  entersElevator?: boolean;
}

export interface DialogueNode {
  text: string;
  options: DialogueOption[];
}

export const CONCIERGE_SCRIPT: Record<string, DialogueNode> = {
  start: {
    text: 'A voice, from nowhere in particular: "Ah. A guest. We were not expecting anyone tonight."',
    options: [
      { label: 'I have a reservation.', next: 'reservation' },
      { label: 'I did not mean to ring.', next: 'apology' },
    ],
  },
  reservation: {
    text: '"Of course you do. Everyone does, eventually. Shall I show you to your room?"',
    options: [
      { label: 'Yes, please.', next: 'room' },
      { label: 'Not yet.', next: 'wait' },
    ],
  },
  apology: {
    text: '"No matter. The bell rings for those who need it, whether they meant to or not."',
    options: [{ label: '...', next: 'start' }],
  },
  room: {
    text: '"Very good. Follow the carpet. It always knows the way, even when the halls do not."',
    options: [{ label: 'Thank you.', next: null, entersElevator: true }],
  },
  wait: {
    text: '"Take your time. The clock behind me has not moved in longer than I can say."',
    options: [{ label: 'Understood.', next: null }],
  },
};

type RenderFn = (node: DialogueNode) => void;

/** Tiny controller over the script above: holds the current node id and
 * exposes select()/close(), re-rendering through the supplied callback
 * rather than touching the DOM itself. */
export class DialogueController {
  private nodeId: string | null = null;

  constructor(
    private readonly script: Record<string, DialogueNode>,
    private readonly render: RenderFn,
    private readonly onClose: (entersElevator: boolean) => void,
  ) {}

  get isOpen(): boolean {
    return this.nodeId !== null;
  }

  start(nodeId = 'start'): void {
    this.nodeId = nodeId;
    this.render(this.script[nodeId]);
  }

  select(option: DialogueOption): void {
    if (option.next === null) {
      this.close(!!option.entersElevator);
      return;
    }
    this.nodeId = option.next;
    this.render(this.script[option.next]);
  }

  close(entersElevator = false): void {
    this.nodeId = null;
    this.onClose(entersElevator);
  }
}
