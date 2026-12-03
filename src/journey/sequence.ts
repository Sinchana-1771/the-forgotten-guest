import * as THREE from 'three';
import { gsap } from 'gsap';
import type { Elevator } from '../world/elevator';
import type { Landing } from '../world/landing';
import { settings } from '../core/settings';
import { startHum, stopHum, buzz, ding, setScene, setRoom, doorSlide, creak, ghostSfx, voice, type SceneId } from '../core/audio';
import { FLOORS, roomByNumber, type FloorNo, type RoomSlot } from '../data/floors';

/**
 * Drives reception -> elevator -> panel -> floor select -> travel -> doors ->
 * landing haunt -> stepping out -> (walk to a room door -> room -> back) and
 * (back to the elevator -> choose another floor). Event-driven, unlike the
 * scroll-driven CameraRig used up to reception.
 *
 * While this sequence is active it owns the camera (main.ts stops calling
 * rig.apply() via `isActive`). The camera is only repositioned while the
 * screen is fully black; every other move is a continuous tween.
 */

export type SequenceStage =
  | 'idle'
  | 'fadingToElevator'
  | 'elevatorReady'
  | 'panelOpen'
  | 'turningBack'
  | 'traveling'
  | 'arriving'
  | 'doorsOpening'
  | 'haunting'
  | 'steppingOut'
  | 'landingReady'
  | 'approachingDoor'
  | 'enteringRoom'
  | 'inRoom'
  | 'leavingRoom'
  | 'returningToElevator';

export interface RoomPlacement {
  pos: THREE.Vector3;
  look: THREE.Vector3;
}

export interface SequenceHooks {
  /** Elevator is ready: show the "press the panel" prompt. */
  onElevatorReady: () => void;
  /** Camera is facing the panel: show the floor selection UI. */
  onPanelOpen: () => void;
  /** Guest is standing in the corridor and may choose a room. */
  onLandingReady: () => void;
  /** The guest left the "choose a room" state (walking to a door, or back to the elevator). */
  onCorridorBusy: () => void;
  /** While the screen is black: true hides the exterior and reception (sky, lights, fog). */
  setEnvironment: (upstairs: boolean) => void;
  /** Which indoor view is visible: the car+corridor, or a room. Called while black. */
  showView: (view: 'car' | 'room') => void;
  /** Builds/shows the room (while black) and returns where the camera goes. */
  enterRoom: (roomNumber: number) => RoomPlacement;
  /** Screen is clear again: open the room's interface. */
  onRoomShown: (roomNumber: number) => void;
  /** About to leave the room: close its interface. */
  onRoomLeaving: () => void;
}

const EYE = 1.6;
/** Height the camera looks at on the door wall: just under eye level, near-level view. */
const DOOR_LOOK_Y = 1.5;

export class JourneySequence {
  stage: SequenceStage = 'idle';
  selectedFloor: FloorNo | null = null;
  currentRoom: number | null = null;

  /** World-space point the camera is currently looking at. */
  private readonly look = new THREE.Vector3();
  /** Base (un-shaken) camera position. */
  private readonly base = new THREE.Vector3();
  /** Where the guest stood in the corridor before entering a room. */
  private readonly corridorPos = new THREE.Vector3();
  private readonly corridorLook = new THREE.Vector3();
  /** First visit per floor receives the full crossing; revisits stay restrained. */
  private readonly apparitionSeen = new Set<FloorNo>();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly elevator: Elevator,
    private readonly landing: Landing,
    /** World-space origin of the elevator car's group. */
    private readonly elevatorOrigin: THREE.Vector3,
    private readonly fadeEl: HTMLElement,
    private readonly hooks: SequenceHooks,
  ) {}

  get isActive(): boolean {
    return this.stage !== 'idle';
  }

  private get doorLook(): THREE.Vector3 {
    const o = this.elevatorOrigin;
    return new THREE.Vector3(o.x, o.y + DOOR_LOOK_Y, o.z + this.elevator.doorPlaneZ);
  }

  private _applyCamera(): void {
    this.camera.position.copy(this.base);
    this.camera.lookAt(this.look);
  }

  private get dur() {
    return settings.reducedMotion ? 0.4 : 1.0;
  }

  /** Fade to black, run `whileBlack`, fade back, then `after`. */
  private _blackout(whileBlack: () => void, after: () => void, fadeIn = this.dur, delay = 0.15): void {
    gsap.to(this.fadeEl, {
      opacity: 1,
      duration: this.dur * 0.7,
      ease: 'power1.in',
      onComplete: () => {
        whileBlack();
        gsap.to(this.fadeEl, { opacity: 0, duration: fadeIn, ease: 'power1.out', delay, onComplete: after });
      },
    });
  }

  private _placeInCar(lookAt: THREE.Vector3): void {
    const o = this.elevatorOrigin;
    this.base.set(o.x, o.y + EYE, o.z + this.elevator.cameraRestZ);
    this.look.copy(lookAt);
    this._applyCamera();
  }

  /** Entry point: called once the guest clicks "Thank you" in the concierge dialogue. */
  begin(): void {
    this.stage = 'fadingToElevator';
    // The scroll hint must never reappear once the guest is inside.
    gsap.killTweensOf('#hint');
    gsap.set('#hint', { opacity: 0 });

    const dur = settings.reducedMotion ? 0.5 : 1.4;
    gsap.to(this.fadeEl, {
      opacity: 1,
      duration: dur,
      ease: 'power1.in',
      onComplete: () => {
        // Screen is fully black: safe to swap environments and move the camera.
        this.hooks.setEnvironment(true);
        this.hooks.showView('car');
        setScene('elevator');
        this._placeInCar(this.doorLook);
        this.elevator.setDoorOpen(0);
        this.elevator.setActiveFloor(null);
        gsap.to(this.fadeEl, {
          opacity: 0,
          duration: dur,
          ease: 'power1.out',
          delay: 0.15,
          onComplete: () => {
            this.stage = 'elevatorReady';
            this.elevator.setPanelGlow(true);
            this.hooks.onElevatorReady();
          },
        });
      },
    });
  }

  /** Guest clicked the physical panel: turn toward it, then show the selection UI. */
  openPanel(): void {
    if (this.stage !== 'elevatorReady') return;
    this.stage = 'panelOpen';
    this.elevator.setPanelGlow(false);
    const target = this.elevator.panelLookAt.clone().add(this.elevatorOrigin);
    this._turnTo(target, settings.reducedMotion ? 0.4 : 1.3, () => this.hooks.onPanelOpen());
  }

  private _turnTo(target: THREE.Vector3, duration: number, onComplete: () => void): void {
    const from = this.look.clone();
    const k = { t: 0 };
    gsap.to(k, {
      t: 1,
      duration,
      ease: 'power2.inOut',
      onUpdate: () => {
        this.look.lerpVectors(from, target, k.t);
        this._applyCamera();
      },
      onComplete,
    });
  }

  /** Called when the guest confirms a floor on the panel. */
  selectFloor(floor: FloorNo): void {
    if (this.stage !== 'panelOpen') return;
    this.selectedFloor = floor;
    this.elevator.setActiveFloor(floor);
    this.stage = 'turningBack';
    // Dress the corridor for this floor now, behind the closed doors.
    this.landing.configureFloor(floor);
    this.landing.setTransform(0);
    this._turnTo(this.doorLook, this.dur, () => this._travel());
  }

  private _tweenDoor(from: number, to: number, duration: number, onComplete: () => void): void {
    const obj = { t: from };
    gsap.to(obj, {
      t: to,
      duration,
      ease: 'power2.inOut',
      onUpdate: () => this.elevator.setDoorOpen(obj.t),
      onComplete,
    });
  }

  private _travel(): void {
    this.stage = 'traveling';
    setScene('elevator');
    if (!settings.muted) startHum();
    const floor = this.selectedFloor!;
    // Longer for higher floors, within reason.
    const travelDur = settings.reducedMotion ? 0.8 : 1.6 + floor * 0.5;
    this.elevator.setActiveFloor(1);
    const tl = gsap.timeline({
      onComplete: () => {
        stopHum();
        this.base.y = this.elevatorOrigin.y + EYE;
        this._applyCamera();
        this._arrive();
      },
    });
    for (let f = 1; f <= floor; f++) {
      tl.call(() => this.elevator.setActiveFloor(f), [], (f / floor) * travelDur * 0.9);
    }
    if (!settings.reducedMotion) tl.call(() => creak(), [], travelDur * 0.58);
    if (!settings.reducedMotion) {
      const s = { t: 0 };
      const baseY = this.elevatorOrigin.y + EYE;
      tl.to(
        s,
        {
          t: 1,
          duration: travelDur,
          ease: 'none',
          onUpdate: () => {
            const env = Math.sin(Math.PI * s.t);
            this.base.y = baseY + Math.sin(s.t * 160) * 0.0025 * env + Math.sin(s.t * 9) * 0.004 * env;
            this._applyCamera();
          },
        },
        0,
      );
    } else {
      tl.set({}, {}, travelDur);
    }
  }

  private _arrive(): void {
    this.stage = 'arriving';
    if (!settings.muted) ding();
    gsap.delayedCall(settings.reducedMotion ? 0.3 : 0.9, () => this._openDoors());
  }

  private _openDoors(): void {
    this.stage = 'doorsOpening';
    doorSlide();
    this._tweenDoor(0, 1, settings.reducedMotion ? 0.6 : 2.2, () => this._haunt());
  }

  private _haunt(): void {
    this.stage = 'haunting';
    const floor = this.selectedFloor!;
    setScene(`floor${floor}` as SceneId);
    const firstVisit = !this.apparitionSeen.has(floor);
    this.apparitionSeen.add(floor);

    if (settings.reducedMotion) {
      this.landing.setTransform(0.72);
      voice.say(FLOORS[floor].voice);
      ghostSfx();
      this.landing.playApparition('glimpse');
      this._stepOut();
      return;
    }

    // The corridor begins presentable, then reveals age in layers while the guest walks into it.
    const transform = { value: 0 };
    this.landing.setTransform(0);
    const tl = gsap.timeline();
    tl.call(() => {
      this.landing.flicker(0.48);
      if (!settings.muted) buzz(0.42);
    }, [], 0.65);
    tl.call(() => {
      this.landing.flicker(0.76);
      if (!settings.muted) buzz(0.66);
    }, [], 1.35);
    tl.call(() => {
      this.landing.flicker(0.92);
      if (!settings.muted) buzz(0.78);
    }, [], 2.15);
    tl.call(() => voice.say(FLOORS[floor].voice), [], 0.95);
    tl.to(transform, { value: 1, duration: 4.1, ease: 'power1.inOut', onUpdate: () => this.landing.setTransform(transform.value) }, 0.7);
    tl.call(() => this._stepOut(), [], 2.05);
    if (firstVisit) tl.call(() => { ghostSfx(); this.landing.playApparition('cross'); }, [], 3.0);
    else if (Math.random() < 0.3) tl.call(() => { ghostSfx(); this.landing.playApparition('glimpse'); }, [], 3.2);
  }

  /** The guest walks across the doorway onto the landing, eye height constant, car behind them. */
  private _stepOut(): void {
    this.stage = 'steppingOut';
    const o = this.elevatorOrigin;
    const startZ = this.base.z;
    const endZ = o.z + this.elevator.landingWallZ + 2.0;
    const farLook = this.landing.farEnd();
    farLook.y = o.y + 1.5;
    const fromLook = this.look.clone();
    const dur = settings.reducedMotion ? 1.0 : 3.2;
    const k = { t: 0 };
    gsap.to(k, {
      t: 1,
      duration: dur,
      ease: 'power1.inOut',
      onUpdate: () => {
        this.base.z = THREE.MathUtils.lerp(startZ, endZ, k.t);
        this.base.y = o.y + EYE + (settings.reducedMotion ? 0 : Math.sin(k.t * Math.PI * 4) * 0.012 * Math.sin(k.t * Math.PI));
        this.look.lerpVectors(fromLook, farLook, THREE.MathUtils.smoothstep(k.t, 0.2, 1));
        this._applyCamera();
      },
      onComplete: () => {
        this.stage = 'landingReady';
        this.hooks.onLandingReady();
      },
    });
  }

  /* --------------------------------------------------- corridor navigation */

  /** Guest clicked a room door: walk to it, then fade into the room. */
  walkToDoor(slot: RoomSlot): void {
    if (this.stage !== 'landingReady') return;
    const roomNumber = this.selectedFloor! * 100 + slot;
    if (!roomByNumber(roomNumber)) return;
    this.stage = 'approachingDoor';
    this.hooks.onCorridorBusy();
    const stand = this.landing.doorStand(slot);
    stand.y = this.base.y;
    const centre = this.landing.doorCentre(slot);
    const fromPos = this.base.clone();
    const fromLook = this.look.clone();
    const k = { t: 0 };
    gsap.to(k, {
      t: 1,
      duration: settings.reducedMotion ? 0.5 : 1.5,
      ease: 'power2.inOut',
      onUpdate: () => {
        this.base.lerpVectors(fromPos, stand, k.t);
        this.look.lerpVectors(fromLook, centre, THREE.MathUtils.smoothstep(k.t, 0, 0.8));
        this._applyCamera();
      },
      onComplete: () => {
        this.corridorPos.copy(this.base);
        this.corridorLook.copy(this.look);
        this.stage = 'enteringRoom';
        this._blackout(
          () => {
            this.hooks.showView('room');
            setRoom(roomNumber);
            const placement = this.hooks.enterRoom(roomNumber);
            this.base.copy(placement.pos);
            this.look.copy(placement.look);
            this._applyCamera();
            this.currentRoom = roomNumber;
          },
          () => {
            this.stage = 'inRoom';
            this.hooks.onRoomShown(roomNumber);
          },
          this.dur * 1.4,
        );
      },
    });
  }

  /** Leave the current room and stand in the corridor again, facing the door just used. */
  leaveRoom(): void {
    if (this.stage !== 'inRoom') return;
    this.stage = 'leavingRoom';
    this.hooks.onRoomLeaving();
    this._blackout(
      () => {
        this.hooks.showView('car');
        setScene(`floor${this.selectedFloor!}` as SceneId);
        this.currentRoom = null;
        this.base.copy(this.corridorPos);
        this.look.copy(this.corridorLook);
        this._applyCamera();
      },
      () => {
        // Turn back to face down the corridor.
        this._turnTo(this.landing.farEnd().setY(this.elevatorOrigin.y + 1.5), settings.reducedMotion ? 0.3 : 1.2, () => {
          this.stage = 'landingReady';
          this.hooks.onLandingReady();
        });
      },
    );
  }

  /** Go back into the car and choose a floor again. */
  returnToElevator(): void {
    if (this.stage !== 'landingReady') return;
    this.stage = 'returningToElevator';
    this.hooks.onCorridorBusy();
    this._blackout(
      () => {
        this.hooks.showView('car');
        setScene('elevator');
        doorSlide();
        this.elevator.setDoorOpen(0);
        this.elevator.setActiveFloor(null);
        this._placeInCar(this.elevator.panelLookAt.clone().add(this.elevatorOrigin));
      },
      () => {
        this.stage = 'panelOpen';
        this.hooks.onPanelOpen();
      },
    );
  }
}
