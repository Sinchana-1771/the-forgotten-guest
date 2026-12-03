import './style.css';
import * as THREE from 'three';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';

import { Engine } from './core/Engine';
import { CameraRig } from './core/CameraRig';
import { ScrollDriver } from './core/ScrollDriver';
import { settings, setReducedMotion, setMuted } from './core/settings';
import { smoothstep } from './core/math';
import { createExterior } from './world/exterior';
import { createReception, RECEPTION_COUNTER_FRONT_Z } from './world/reception';
import {
  EXTERIOR_KEYFRAMES,
  THRESHOLD_KEYFRAMES,
  RECEPTION_KEYFRAMES,
  JOURNEY_SCROLL_VH,
  DOOR_OPEN_WINDOW,
} from './journey/keyframes';
import { CONCIERGE_SCRIPT, DialogueController, type DialogueNode } from './journey/dialogue';
import { createElevator } from './world/elevator';
import { createLanding, LANDING_DEPTH } from './world/landing';
import { JourneySequence } from './journey/sequence';
import { createRooms } from './world/rooms3d';
import { createRoomUi } from './ui/rooms';
import * as Audio from './core/audio';
import { createPrivacy } from './ui/privacy';
import { createAccount } from './ui/account';
import * as Store from './data/store';
import { FLOORS, FLOOR_NUMBERS, type FloorNo, type RoomSlot } from './data/floors';

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);

// Browsers like to restore the previous scroll position on reload. We let them:
// the ScrollDriver starts the camera there instead of replaying the journey.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('stage');
const engine = new Engine(canvas, settings.tier);

// Fog thickens distance into a dark violet haze, which is also what lets the
// facade sit back in the dark and the lit windows read as warm islands.
const exteriorFog = new THREE.FogExp2(0x1b1026, 0.021);
engine.scene.fog = exteriorFog;

const world = createExterior(settings.tier);
engine.scene.add(world.group);

const reception = createReception();
engine.scene.add(reception.group);

// Elevator + landing live far from the rest of the hotel (well outside the
// exterior/reception footprint) so they never intersect that geometry. The
// camera only ever sees them while the screen is fully black (scene-fade) or
// once it has been placed inside the elevator car by the sequence
// controller, so their world position relative to reception does not matter
// beyond "far enough away not to be glimpsed".
// Well below the exterior's y=-40 underlay plane, so no floor is coplanar with it.
const ELEVATOR_Y = -100;
const elevator = createElevator();
elevator.group.position.set(0, ELEVATOR_Y, 0);
engine.scene.add(elevator.group);

const landing = createLanding(elevator.doorOpeningW, elevator.doorOpeningH);
// The landing sits directly beyond the elevator's front (+z) door plane, so
// opening the doors reveals it with no cut. The landing's own geometry is
// built with its far wall/chandelier/furniture at local z = -DEPTH/2 and its
// open (door-facing) edge at local z = +DEPTH/2 (see landing.ts), so its
// origin must sit DEPTH/2 beyond the door plane for the open edge to land
// exactly at the doorway — placing it at the door plane itself would put
// all of the landing's content behind the camera instead of in front of it.
// The landing is authored with its back wall (painting, console, chandelier)
// at local -z and its open edge at local +z, so it is turned 180 degrees about
// Y: its open edge (local +z, where the door-cut front wall is) then meets the
// elevator's door pocket at elevator.landingWallZ, and the back wall ends up
// at the far end facing the car.
landing.group.rotation.y = Math.PI;
landing.group.position.set(0, ELEVATOR_Y, elevator.landingWallZ + LANDING_DEPTH / 2);
engine.scene.add(landing.group);

// One combined spline for the whole journey so far (exterior + threshold +
// reception). Concatenating into a single CameraRig, rather than building a
// separate rig per stage, is what keeps the Catmull-Rom curve (and its
// one-time-only start-of-journey acceleration ramp) continuous across every
// handoff.
const rig = new CameraRig([...EXTERIOR_KEYFRAMES, ...THRESHOLD_KEYFRAMES, ...RECEPTION_KEYFRAMES]);
const scroll = new ScrollDriver($('scroll-space'), JOURNEY_SCROLL_VH);

/*
 * The one render loop. GSAP's ticker is the single clock for the whole app, so
 * scripted GSAP timelines (neon dips, fades) and scroll-driven camera motion
 * are always in step.
 *
 * lagSmoothing(0): by default GSAP pretends a long frame (tab switch, GC pause)
 * was short, which would make our dt-based smoothing stall. We want real time.
 */
gsap.ticker.lagSmoothing(0);

// Responsiveness of the camera to scroll (higher = tighter, lower = floatier).
// ~9 gives a ~110 ms time constant: smooth, but you never feel it "chasing".
const LAMBDA_NORMAL = 9;
const LAMBDA_REDUCED = 24;

let moved = false;
gsap.ticker.add((_time, deltaMs) => {
  const dt = Math.min(deltaMs / 1000, 0.05); // never integrate a huge jump

  // Once the guest commits to the elevator, JourneySequence owns the camera
  // outright (it is no longer a function of scroll position), so the scroll
  // rig is skipped entirely rather than fighting it every frame.
  if (!sequence.isActive) {
    const progress = scroll.update(dt, settings.reducedMotion ? LAMBDA_REDUCED : LAMBDA_NORMAL);
    Audio.setScene(progress < 0.78 ? 'exterior' : 'reception');
    rig.apply(engine.camera, progress, engine.aspect);
    // Doors are a pure function of progress, not a tween: scrolling back closes
    // them along the same curve, and pausing scroll leaves them exactly where
    // they are. smoothstep (not a linear ramp) gives the swing an easing shape
    // without introducing any time-based animation of its own.
    world.setDoorProgress(smoothstep(DOOR_OPEN_WINDOW[0], DOOR_OPEN_WINDOW[1], progress));

    if (!moved && progress > 0.012) {
      moved = true;
      gsap.to('#hint', { opacity: 0, duration: 0.8, ease: 'power1.out', overwrite: true });
    }
  }
  world.update(dt);
  reception.update(dt);
  elevator.update(dt);
  landing.update(dt);
  rooms.update(dt);
  engine.render(dt);
});

/* ------------------------------------------------------------- intro */

// The veil hides the very first frames (shader compile, texture upload) and
// then fades away like eyes adjusting. Reduced motion: shorter, no hint delay.
const intro = settings.reducedMotion ? 0.4 : 2.4;
gsap.to('#veil', {
  opacity: 0,
  duration: intro,
  delay: 0.25,
  ease: 'power1.inOut',
  onComplete: () => {
    $('veil').style.display = 'none';
  },
});
// The hint fades in late; guard it against the guest having already started the
// journey by then (an unguarded delayed tween would reappear after the fade-out).
gsap.delayedCall(intro + 0.4, () => {
  if (moved || scroll.target >= 0.012 || sequence.isActive) return;
  gsap.to('#hint', { opacity: 0.85, duration: 1.6, ease: 'power1.out', overwrite: true });
});

/* ---------------------------------------------------------- controls */

const skipBtn = $<HTMLButtonElement>('btn-skip');
const motionBtn = $<HTMLButtonElement>('btn-motion');

// "Skip ahead" glides to the end of the journey that exists so far. It uses the
// same scroll position as the guest does, so the camera follows through the
// normal smoothing and any touch or key press takes control back instantly.
skipBtn.addEventListener('click', () => {
  gsap.to(window, {
    scrollTo: { y: 'max', autoKill: true },
    duration: settings.reducedMotion ? 0.6 : 2.6,
    ease: 'power2.inOut',
  });
});
for (const evt of ['wheel', 'touchstart', 'keydown'] as const) {
  window.addEventListener(evt, () => gsap.killTweensOf(window), { passive: true });
}

const renderMotionLabel = () => {
  motionBtn.textContent = `Reduced motion: ${settings.reducedMotion ? 'on' : 'off'}`;
  motionBtn.setAttribute('aria-pressed', String(settings.reducedMotion));
};
motionBtn.addEventListener('click', () => {
  setReducedMotion(!settings.reducedMotion);
  renderMotionLabel();
});
renderMotionLabel();

const muteBtn = $<HTMLButtonElement>('btn-mute');
const captionEl = $<HTMLParagraphElement>('caption');
Audio.onCaption((text, visible) => {
  captionEl.textContent = text;
  captionEl.classList.toggle('visible', visible);
});
Audio.setScene('exterior');
for (const event of ['pointerdown', 'touchstart', 'keydown', 'wheel'] as const) {
  window.addEventListener(event, () => Audio.unlock(), { capture: true, passive: true, once: true });
}
const renderMuteLabel = () => {
  muteBtn.textContent = `Sound: ${settings.muted ? 'off' : 'on'}`;
  muteBtn.setAttribute('aria-pressed', String(settings.muted));
};
muteBtn.addEventListener('click', () => {
  setMuted(!settings.muted);
  renderMuteLabel();
});
renderMuteLabel();

/* ------------------------------------------------------- bell & concierge */

// The bell can only be rung once the camera has essentially reached the
// reception rest point (progress ~1): the hint and the raycast both gate on
// being within a small distance of the counter, which also doubles as "is
// the bell actually readable on screen right now".
const bellHint = $<HTMLParagraphElement>('bell-hint');
const dialogueEl = $<HTMLDivElement>('dialogue');
const dialogueText = $<HTMLParagraphElement>('dialogue-text');
const dialogueOptions = $<HTMLDivElement>('dialogue-options');

const renderDialogue: (node: DialogueNode) => void = (node) => {
  dialogueEl.hidden = false;
  dialogueText.textContent = node.text;
  dialogueOptions.innerHTML = '';
  for (const opt of node.options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = opt.label;
    btn.addEventListener('click', () => dialogue.select(opt));
    dialogueOptions.appendChild(btn);
  }
};
const dialogue = new DialogueController(CONCIERGE_SCRIPT, renderDialogue, (entersElevator) => {
  dialogueEl.hidden = true;
  if (entersElevator) sequence.begin();
});

/* ------------------------------------------------------- elevator sequence */

const sceneFadeEl = $<HTMLDivElement>('scene-fade');
const floorPanelEl = $<HTMLDivElement>('floor-panel');
const panelOpenEl = $<HTMLButtonElement>('panel-open');
const floorListEl = $<HTMLDivElement>('floor-panel-list');
const floorConfirmEl = $<HTMLButtonElement>('floor-confirm');
const corridorUiEl = $<HTMLDivElement>('corridor-ui');
const corridorDoorsEl = $<HTMLDivElement>('corridor-doors');
const corridorHintEl = $<HTMLParagraphElement>('corridor-hint');
const roomUiEl = $<HTMLElement>('room-ui');

const rooms = createRooms();
engine.scene.add(rooms.group);
const roomUi = createRoomUi(roomUiEl, () => sequence.leaveRoom());
// The hotel's records live on its server; load them (and any older browser-only entries) now.
void Store.init();
const privacy = createPrivacy(document.getElementById('privacy-ui') as HTMLElement);
const accountUi = createAccount(document.getElementById('account-ui') as HTMLElement);
const accountButton = $<HTMLButtonElement>('btn-account');
const renderAccountLabel = () => { accountButton.textContent = Store.info().account ? 'Account' : 'Sign in'; };
Store.subscribe(renderAccountLabel);
renderAccountLabel();
accountButton.addEventListener('click', () => accountUi.open());
$('btn-privacy').addEventListener('click', () => privacy.open());
window.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  privacy.close();
  accountUi.close();
});

const sequence = new JourneySequence(engine.camera, elevator, landing, elevator.group.position, sceneFadeEl, {
  onElevatorReady: () => {
    bellHint.textContent = 'Press the panel';
    panelOpenEl.hidden = false;
  },
  onPanelOpen: () => {
    panelOpenEl.hidden = true;
    showFloorPanel();
  },
  onLandingReady: () => {
    const f = FLOORS[sequence.selectedFloor!];
    corridorHintEl.textContent = `Floor ${f.no}, ${f.name}. Click a brass-plated door to enter: ${f.rooms.map((r) => r.number).join(', ')}.`;
    corridorDoorsEl.replaceChildren(...f.rooms.map((room) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${room.number} · ${room.name}`;
      button.addEventListener('click', () => sequence.walkToDoor(room.slot));
      return button;
    }));
    corridorUiEl.hidden = false;
  },
  onCorridorBusy: () => {
    corridorUiEl.hidden = true;
  },
  // While the screen is black: the exterior and reception (sky dome, their scene-wide
  // lights, fog-lit geometry) are hidden so only the car and landing are lit by their
  // own lights. Hidden groups are skipped by the renderer, lights included.
  setEnvironment: (upstairs) => {
    world.group.visible = !upstairs;
    reception.group.visible = !upstairs;
    engine.scene.fog = upstairs ? null : exteriorFog;
    // The car is only 2.8 m deep, so a wider lens is needed to frame floor-to-ceiling from inside.
    engine.setMinFov(upstairs ? 64 : 50);
  },
  showView: (view) => {
    const inRoom = view === 'room';
    elevator.group.visible = !inRoom;
    landing.group.visible = !inRoom;
    if (!inRoom) rooms.hide();
    // The room panel covers the right side on wide screens: shift the view so the room stays in the clear part.
    engine.setSideInset(inRoom && window.innerWidth > 760 ? Math.min(580, window.innerWidth) : 0);
  },
  enterRoom: (n) => rooms.show(n),
  onRoomShown: (n) => roomUi.open(n),
  onRoomLeaving: () => roomUi.close(),
});

/* Floor selection: four cards built from the floor data; pressing one lights its
   button on the brass plate, and Ascend starts the existing travel sequence. */
let pickedFloor: FloorNo | null = null;
const floorButtons = new Map<FloorNo, HTMLButtonElement>();
const chooseFloor = (floor: FloorNo, physical: boolean) => {
  const confirm = physical && pickedFloor === floor;
  pickedFloor = floor;
  for (const [n, el] of floorButtons) el.setAttribute('aria-checked', String(n === floor));
  floorConfirmEl.disabled = false;
  floorConfirmEl.textContent = `Ascend to ${FLOORS[floor].name}`;
  elevator.pressFloor(floor);
  Audio.buttonPress();
  window.setTimeout(Audio.buttonRelease, 110);
  if (confirm) {
    floorPanelEl.hidden = true;
    sequence.selectFloor(floor);
  }
};
for (const n of FLOOR_NUMBERS) {
  const f = FLOORS[n];
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'fp-floor';
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-checked', 'false');
  b.dataset.floor = String(n);
  b.innerHTML = '<span class="fp-num"></span><span><span class="fp-name"></span><span class="fp-quote"></span><span class="fp-purpose"></span></span>';
  b.querySelector('.fp-num')!.textContent = String(n);
  b.querySelector('.fp-name')!.textContent = f.name;
  b.querySelector('.fp-quote')!.textContent = `“${f.quote}”`;
  b.querySelector('.fp-purpose')!.textContent = f.purpose;
  b.addEventListener('click', () => chooseFloor(n, false));
  floorButtons.set(n, b);
  floorListEl.appendChild(b);
}
function showFloorPanel(): void {
  pickedFloor = null;
  for (const el of floorButtons.values()) el.setAttribute('aria-checked', 'false');
  floorConfirmEl.disabled = true;
  floorConfirmEl.textContent = 'Ascend';
  elevator.setActiveFloor(null);
  floorPanelEl.hidden = false;
}
floorConfirmEl.addEventListener('click', () => {
  if (pickedFloor === null) return;
  floorPanelEl.hidden = true;
  sequence.selectFloor(pickedFloor);
});
panelOpenEl.addEventListener('click', () => {
  if (sequence.stage !== 'elevatorReady') return;
  bellHint.classList.remove('visible');
  sequence.openPanel();
});

$('corridor-elevator').addEventListener('click', () => sequence.returnToElevator());

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
let nearBell = false;

const aim = (clientX: number, clientY: number) => {
  const rect = canvas.getBoundingClientRect();
  pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, engine.camera);
};

const pickBell = (clientX: number, clientY: number): boolean => {
  aim(clientX, clientY);
  return raycaster.intersectObject(reception.bell, true).length > 0;
};
const pickPanel = (clientX: number, clientY: number): boolean => {
  aim(clientX, clientY);
  return raycaster.intersectObject(elevator.panel, true).length > 0;
};
const pickFloorButton = (clientX: number, clientY: number): FloorNo | null => {
  aim(clientX, clientY);
  const hits = raycaster.intersectObject(elevator.panel, true);
  for (const hit of hits) {
    for (let object: THREE.Object3D | null = hit.object; object && object !== elevator.panel.parent; object = object.parent) {
      const floor = object.userData.floor as number | undefined;
      if (floor && FLOOR_NUMBERS.includes(floor as FloorNo)) return floor as FloorNo;
    }
  }
  return null;
};
/** The room slot (1..3) of the guest-room door under the pointer, if any. */
const pickDoor = (clientX: number, clientY: number): RoomSlot | null => {
  aim(clientX, clientY);
  const hit = raycaster.intersectObjects(landing.doors, true)[0];
  for (let o: THREE.Object3D | null = hit?.object ?? null; o; o = o.parent) if (o.userData.slot) return o.userData.slot as RoomSlot;
  return null;
};

canvas.addEventListener('click', (ev) => {
  if (sequence.stage === 'elevatorReady') {
    if (pickPanel(ev.clientX, ev.clientY)) {
      bellHint.classList.remove('visible');
      sequence.openPanel();
    }
    return;
  }
  if (sequence.stage === 'panelOpen') {
    const floor = pickFloorButton(ev.clientX, ev.clientY);
    if (floor) chooseFloor(floor, true);
    return;
  }
  if (sequence.stage === 'landingReady') {
    const slot = pickDoor(ev.clientX, ev.clientY);
    if (slot) sequence.walkToDoor(slot);
    return;
  }
  if (sequence.isActive) return;
  if (dialogue.isOpen) return; // dialogue has its own buttons; ignore clicks through to the canvas
  if (!nearBell) return;
  if (pickBell(ev.clientX, ev.clientY)) {
    reception.ringBell();
    dialogue.start();
  }
});

canvas.addEventListener('pointermove', (ev) => {
  if (sequence.stage === 'elevatorReady') {
    elevator.setHover(null);
    canvas.style.cursor = pickPanel(ev.clientX, ev.clientY) ? 'pointer' : 'auto';
  } else if (sequence.stage === 'panelOpen') {
    const floor = pickFloorButton(ev.clientX, ev.clientY);
    elevator.setHover(floor);
    canvas.style.cursor = floor ? 'pointer' : 'auto';
  } else if (sequence.stage === 'landingReady') {
    elevator.setHover(null);
    canvas.style.cursor = pickDoor(ev.clientX, ev.clientY) ? 'pointer' : 'auto';
  }
});

// Keep the canvas's cursor and the "click the bell" hint tied to actual
// proximity to the counter, computed from scroll progress rather than a
// live distance check, since the camera's position for any given progress
// is already known from the keyframes.
gsap.ticker.add(() => {
  if (sequence.isActive) {
    bellHint.classList.toggle('visible', sequence.stage === 'elevatorReady');
    if (sequence.stage !== 'elevatorReady' && sequence.stage !== 'panelOpen' && sequence.stage !== 'landingReady') canvas.style.cursor = 'auto';
    return;
  }
  const dz = Math.abs(engine.camera.position.z - RECEPTION_COUNTER_FRONT_Z);
  // Narrow-screen framing leaves the camera about four metres from the counter.
  nearBell = dz < 6 && scroll.target > 0.98;
  if (!dialogue.isOpen) {
    bellHint.classList.toggle('visible', nearBell);
  } else {
    bellHint.classList.remove('visible');
  }
  canvas.style.cursor = nearBell ? 'pointer' : 'auto';
});
// Development-only handle for inspecting the scene from the console / tests.
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__hotel = {
    engine,
    scroll,
    rig,
    world,
    reception,
    dialogue,
    sequence,
    elevator,
    landing,
    rooms,
    roomUi,
    Audio,
    THREE,
  };
}
