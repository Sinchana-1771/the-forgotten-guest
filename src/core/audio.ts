import { onSettingsChange, settings } from './settings';

export type SceneId = 'silence' | 'exterior' | 'reception' | 'elevator' | 'floor1' | 'floor2' | 'floor3' | 'floor4' | 'room';
export interface VoiceLine {
  id: string;
  text: string;
  /** Optional local asset URL. When absent, a local browser voice is tried. */
  asset?: string;
}

type Stoppable = AudioScheduledSourceNode;
type CaptionListener = (text: string, visible: boolean) => void;

let context: AudioContext | null = null;
let master: GainNode | null = null;
let limiter: DynamicsCompressorNode | null = null;
let unlocked = false;
let audioFailure = '';
let scene: SceneId = 'exterior';
let roomNumber: number | null = null;
let ambientBus: GainNode | null = null;
let ambientNodes: Stoppable[] = [];
let eventTimers: number[] = [];
let musicBus: GainNode | null = null;
let musicFilter: BiquadFilterNode | null = null;
let musicVoices: OscillatorNode[] = [];
let musicNodes: OscillatorNode[] = [];
let musicStarts = 0;
let hum: { oscillator: OscillatorNode; gain: GainNode } | null = null;
let voiceAudio: HTMLAudioElement | null = null;
let captionListener: CaptionListener | null = null;
let captionTimer = 0;
const spoken = new Set<string>();
let lastVoiceAt = -Infinity;
const VOICE_GAP_MS = 40000;
const MASTER_LEVEL = 0.92;

const fail = (message: string) => {
  audioFailure = message;
  captionListener?.('The hotel’s sound could not begin on this device.', true);
};

const createContext = (): AudioContext | null => {
  if (settings.muted || !unlocked) return null;
  if (!context) {
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        fail('Web Audio is unavailable.');
        return null;
      }
      context = new Ctor();
      master = context.createGain();
      master.gain.value = MASTER_LEVEL;
      limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -16;
      limiter.knee.value = 8;
      limiter.ratio.value = 4;
      limiter.attack.value = 0.008;
      limiter.release.value = 0.28;
      master.connect(limiter).connect(context.destination);
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Audio context creation failed.');
      return null;
    }
  }
  if (context.state === 'suspended') void context.resume().catch(() => fail('Audio playback was blocked.'));
  return context;
};

const destination = (): GainNode | null => {
  if (!createContext()) return null;
  return master;
};

const stopNode = (node: Stoppable) => {
  try { node.stop(); } catch { /* It may already have ended. */ }
  node.disconnect();
};

const stopAmbient = () => {
  eventTimers.forEach((id) => window.clearTimeout(id));
  eventTimers = [];
  ambientNodes.forEach(stopNode);
  ambientNodes = [];
  ambientBus?.disconnect();
  ambientBus = null;
};

const stopMusic = () => {
  musicNodes.forEach((node) => {
    try { node.stop(); } catch { /* already stopped */ }
    node.disconnect();
  });
  musicNodes = [];
  musicVoices = [];
  musicFilter?.disconnect();
  musicFilter = null;
  musicBus?.disconnect();
  musicBus = null;
};

const oscillator = (type: OscillatorType, frequency: number, level: number, bus: AudioNode) => {
  const c = context!;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.value = level;
  osc.connect(gain).connect(bus);
  osc.start();
  ambientNodes.push(osc);
  return { osc, gain };
};

const noiseSource = (level: number, frequency: number, bus: AudioNode) => {
  const c = context!;
  const buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = c.createBufferSource();
  const filter = c.createBiquadFilter();
  const gain = c.createGain();
  source.buffer = buffer;
  source.loop = true;
  filter.type = 'lowpass';
  filter.frequency.value = frequency;
  gain.gain.value = level;
  source.connect(filter).connect(gain).connect(bus);
  source.start();
  ambientNodes.push(source);
};

const tone = (frequency: number, length: number, level: number, type: OscillatorType = 'sine', endFrequency = frequency) => {
  const c = createContext();
  const out = destination();
  if (!c || !out) return;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, c.currentTime);
  if (endFrequency !== frequency) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), c.currentTime + length);
  gain.gain.setValueAtTime(Math.max(0.0001, level), c.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + length);
  osc.connect(gain).connect(out);
  osc.start();
  osc.stop(c.currentTime + length + 0.02);
};

const noiseBurst = (length: number, level: number, frequency: number) => {
  const c = createContext();
  const out = destination();
  if (!c || !out) return;
  const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const source = c.createBufferSource();
  const filter = c.createBiquadFilter();
  const gain = c.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = 0.8;
  gain.gain.value = level;
  source.connect(filter).connect(gain).connect(out);
  source.start();
};

const scheduleEvent = (fn: () => void, minSeconds: number, maxSeconds: number) => {
  const run = () => {
    if (settings.muted || !unlocked || scene === 'silence') return;
    fn();
    eventTimers.push(window.setTimeout(run, (minSeconds + Math.random() * (maxSeconds - minSeconds)) * 1000));
  };
  eventTimers.push(window.setTimeout(run, (minSeconds + Math.random() * (maxSeconds - minSeconds)) * 1000));
};

const musicMood = () => {
  if (!context || !musicBus || !musicFilter || musicVoices.length < 4) return;
  const moods: Record<SceneId, { gain: number; cutoff: number; notes: [number, number, number, number] }> = {
    silence: { gain: 0.0001, cutoff: 260, notes: [73.42, 87.31, 110, 146.83] },
    exterior: { gain: 0.082, cutoff: 740, notes: [73.42, 87.31, 110, 146.83] },
    reception: { gain: 0.075, cutoff: 680, notes: [73.42, 87.31, 110, 130.81] },
    elevator: { gain: 0.064, cutoff: 520, notes: [69.3, 82.41, 103.83, 138.59] },
    floor1: { gain: 0.072, cutoff: 610, notes: [73.42, 87.31, 110, 146.83] },
    floor2: { gain: 0.074, cutoff: 540, notes: [69.3, 82.41, 103.83, 138.59] },
    floor3: { gain: 0.078, cutoff: 650, notes: [65.41, 77.78, 98, 130.81] },
    floor4: { gain: 0.068, cutoff: 430, notes: [61.74, 73.42, 92.5, 123.47] },
    room: { gain: 0.07, cutoff: 560, notes: [65.41, 77.78, 98, 130.81] },
  };
  const mood = moods[scene];
  musicBus.gain.cancelScheduledValues(context.currentTime);
  musicBus.gain.setTargetAtTime(settings.muted ? 0.0001 : mood.gain, context.currentTime, 1.8);
  musicFilter.frequency.setTargetAtTime(mood.cutoff, context.currentTime, 2.2);
  musicVoices.forEach((voiceNode, i) => voiceNode.frequency.exponentialRampToValueAtTime(mood.notes[i], context!.currentTime + 3.2));
};

const startMusic = () => {
  const c = createContext();
  const out = destination();
  if (!c || !out || musicBus) return;
  musicStarts++;
  musicBus = c.createGain();
  musicBus.gain.value = 0.0001;
  musicFilter = c.createBiquadFilter();
  musicFilter.type = 'lowpass';
  musicFilter.frequency.value = 620;
  musicFilter.Q.value = 0.7;
  musicFilter.connect(musicBus).connect(out);

  const levels = [0.032, 0.022, 0.017, 0.011];
  const types: OscillatorType[] = ['sine', 'triangle', 'sine', 'sine'];
  for (let i = 0; i < 4; i++) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = types[i];
    osc.frequency.value = [73.42, 87.31, 110, 146.83][i];
    osc.detune.value = i % 2 ? -4 : 3;
    gain.gain.value = levels[i];
    osc.connect(gain).connect(musicFilter);
    osc.start();
    musicVoices.push(osc);
    musicNodes.push(osc);
  }
  const lfo = c.createOscillator();
  const lfoGain = c.createGain();
  lfo.frequency.value = 0.075;
  lfoGain.gain.value = 0.007;
  lfo.connect(lfoGain).connect(musicBus.gain);
  lfo.start();
  musicNodes.push(lfo);
  musicMood();
};

const roomEvents = () => {
  const number = roomNumber ?? 0;
  const floor = Math.floor(number / 100);
  if (floor === 1) {
    oscillator('sine', 49, 0.007, ambientBus!);
    noiseSource(0.011, 470, ambientBus!);
  } else if (floor === 2) {
    oscillator('sine', 42, 0.006, ambientBus!);
    noiseSource(0.015, 390, ambientBus!);
  } else if (floor === 3) {
    oscillator('triangle', 46, 0.007, ambientBus!);
    noiseSource(0.009, 690, ambientBus!);
  } else {
    oscillator('sine', 32, 0.008, ambientBus!);
    noiseSource(0.019, 300, ambientBus!);
  }

  const events: Record<number, () => void> = {
    101: () => { tone(1080, 0.035, 0.026, 'square'); window.setTimeout(() => noiseBurst(0.08, 0.018, 1500), 160); },
    102: () => noiseBurst(0.42, 0.026, 420),
    103: () => noiseBurst(0.5, 0.02, 980),
    201: () => { tone(1180, 0.04, 0.025, 'square'); window.setTimeout(() => tone(830, 0.035, 0.018, 'square'), 280); },
    202: () => noiseBurst(0.65, 0.022, 1050),
    203: () => tone(196, 1.5, 0.018, 'sine', 98),
    301: () => { tone(190, 0.12, 0.025, 'triangle', 105); noiseBurst(0.16, 0.018, 520); },
    302: () => noiseBurst(0.08, 0.024, 1850),
    303: () => noiseBurst(0.35, 0.022, 790),
    401: () => noiseBurst(1.4, 0.021, 230),
    402: () => { tone(128, 0.42, 0.025, 'triangle', 74); noiseBurst(0.35, 0.018, 330); },
    403: () => noiseBurst(0.72, 0.022, 870),
  };
  if (events[number]) scheduleEvent(events[number], number === 201 ? 3.8 : 7, number === 201 ? 6.2 : 14);
};

const startAmbient = () => {
  stopAmbient();
  const c = createContext();
  const out = destination();
  if (!c || !out || scene === 'silence') return;
  ambientBus = c.createGain();
  ambientBus.gain.value = scene === 'elevator' ? 0.88 : 0.76;
  ambientBus.connect(out);

  if (scene === 'exterior') {
    oscillator('sine', 31, 0.008, ambientBus);
    noiseSource(0.024, 310, ambientBus);
    scheduleEvent(() => { tone(176, 1.6, 0.018, 'sine', 88); noiseBurst(1.2, 0.014, 260); }, 9, 17);
  } else if (scene === 'reception') {
    oscillator('sine', 38, 0.007, ambientBus);
    noiseSource(0.013, 420, ambientBus);
    scheduleEvent(() => tone(980, 0.04, 0.025, 'square', 760), 4, 7);
  } else if (scene === 'elevator') {
    oscillator('sine', 38, 0.014, ambientBus);
    oscillator('triangle', 61, 0.008, ambientBus);
  } else if (scene === 'floor1') {
    oscillator('sine', 52, 0.011, ambientBus);
    noiseSource(0.014, 420, ambientBus);
    scheduleEvent(() => { tone(1150, 0.035, 0.028, 'square'); window.setTimeout(() => tone(820, 0.03, 0.019, 'square'), 120); }, 3.5, 6.5);
    scheduleEvent(() => noiseBurst(0.38, 0.022, 900), 8, 15);
  } else if (scene === 'floor2') {
    oscillator('sine', 43, 0.01, ambientBus);
    noiseSource(0.02, 520, ambientBus);
    scheduleEvent(() => { tone(105, 0.12, 0.034, 'triangle', 72); window.setTimeout(() => tone(92, 0.11, 0.023, 'triangle', 65), 430); }, 7, 13);
    scheduleEvent(() => { tone(720, 0.8, 0.021, 'sine', 650); window.setTimeout(() => tone(720, 0.7, 0.016, 'sine', 650), 1300); }, 14, 24);
  } else if (scene === 'floor3') {
    oscillator('triangle', 47, 0.011, ambientBus);
    oscillator('sine', 71, 0.006, ambientBus);
    noiseSource(0.012, 760, ambientBus);
    scheduleEvent(() => noiseBurst(0.06, 0.032, 1700), 2.5, 5.2);
    scheduleEvent(() => tone(330, 0.42, 0.021, 'triangle', 225), 9, 16);
  } else if (scene === 'floor4') {
    oscillator('sine', 34, 0.012, ambientBus);
    noiseSource(0.027, 330, ambientBus);
    scheduleEvent(() => noiseBurst(1.5, 0.02, 250), 6, 12);
    scheduleEvent(() => { tone(88, 0.16, 0.022, 'sine', 62); window.setTimeout(() => tone(70, 0.14, 0.015, 'sine', 52), 520); }, 10, 18);
  } else if (scene === 'room') roomEvents();
};

export function unlock(): void {
  if (settings.muted) return;
  unlocked = true;
  const c = createContext();
  if (!c) return;
  startMusic();
  startAmbient();
}

export function setScene(id: SceneId): void {
  if (scene === id) {
    musicMood();
    return;
  }
  scene = id;
  roomNumber = id === 'room' ? roomNumber : null;
  if (!settings.muted && unlocked) {
    startAmbient();
    startMusic();
    musicMood();
  }
}

export function setRoom(number: number): void {
  const changed = roomNumber !== number || scene !== 'room';
  roomNumber = number;
  scene = 'room';
  if (changed && !settings.muted && unlocked) startAmbient();
  startMusic();
  musicMood();
}

export function silenceLoop(): void {
  setScene('silence');
  stopHum();
}

export function startHum(): void {
  const c = createContext();
  const out = destination();
  if (!c || !out) return;
  stopHum();
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'sawtooth';
  osc.frequency.value = 58;
  gain.gain.value = 0.0001;
  osc.connect(gain).connect(out);
  osc.start();
  gain.gain.exponentialRampToValueAtTime(0.042, c.currentTime + 0.45);
  hum = { oscillator: osc, gain };
}

export function stopHum(): void {
  if (!hum) return;
  const active = hum;
  hum = null;
  if (!context) return;
  active.gain.gain.cancelScheduledValues(context.currentTime);
  active.gain.gain.setValueAtTime(Math.max(0.0001, active.gain.gain.value), context.currentTime);
  active.gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.28);
  window.setTimeout(() => { try { active.oscillator.stop(); } catch { /* already stopped */ } }, 320);
}

export const buttonPress = (): void => tone(215, 0.075, 0.048, 'square', 118);
export const buttonRelease = (): void => tone(145, 0.055, 0.028, 'square', 90);
export const doorSlide = (): void => noiseBurst(1.15, 0.044, 260);
export const creak = (): void => { tone(102, 0.55, 0.032, 'sawtooth', 48); noiseBurst(0.55, 0.021, 410); };
export const ghostSfx = (): void => { tone(180, 1.8, 0.027, 'sine', 54); noiseBurst(1.6, 0.028, 620); };

export function buzz(strength = 1): void {
  tone(130 + Math.random() * 32, 0.18 + Math.random() * 0.12, 0.041 * strength, 'square', 72);
}

export function ding(): void {
  tone(880, 1.1, 0.075, 'sine', 875);
  window.setTimeout(() => tone(1320, 0.75, 0.028, 'sine', 1315), 45);
}

export const onCaption = (listener: CaptionListener): void => {
  captionListener = listener;
};

export function caption(text: string, duration = 5200): void {
  captionListener?.(text, true);
  window.clearTimeout(captionTimer);
  captionTimer = window.setTimeout(() => captionListener?.(text, false), duration);
}

const localVoice = (text: string) => {
  if (!('speechSynthesis' in window)) return false;
  const voices = window.speechSynthesis.getVoices();
  const selected = voices.find((candidate) => candidate.localService && /^en(-|_)/i.test(candidate.lang))
    ?? voices.find((candidate) => candidate.localService);
  if (!selected) return false;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = selected;
  utterance.rate = 0.78;
  utterance.pitch = 0.72;
  utterance.volume = 0.76;
  window.speechSynthesis.speak(utterance);
  return true;
};

const assetVoice = (line: VoiceLine) => {
  if (!line.asset) return false;
  voiceAudio?.pause();
  const audio = new Audio(line.asset);
  audio.volume = 0.76;
  voiceAudio = audio;
  void audio.play().catch(() => localVoice(line.text));
  return true;
};

export const voice = {
  say(line: VoiceLine): boolean {
    caption(line.text);
    const now = performance.now();
    if (spoken.has(line.id) || now - lastVoiceAt < VOICE_GAP_MS) return false;
    spoken.add(line.id);
    lastVoiceAt = now;
    if (settings.muted || !unlocked) return false;
    return assetVoice(line) || localVoice(line.text);
  },
  resetForTests(): void {
    spoken.clear();
    lastVoiceAt = -Infinity;
  },
};

onSettingsChange(() => {
  if (settings.muted) {
    stopAmbient();
    stopHum();
    stopMusic();
    voiceAudio?.pause();
    voiceAudio = null;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (master && context) master.gain.setTargetAtTime(0.0001, context.currentTime, 0.03);
  } else {
    unlocked = true;
    const c = createContext();
    if (master && c) master.gain.setTargetAtTime(MASTER_LEVEL, c.currentTime, 0.03);
    startMusic();
    startAmbient();
  }
});

export function debug() {
  return {
    scene,
    roomNumber,
    muted: settings.muted,
    unlocked,
    context: context?.state ?? 'not-created',
    musicActive: musicNodes.length > 0,
    musicStarts,
    musicNodes: musicNodes.length,
    ambientActive: ambientNodes.length > 0,
    ambientNodes: ambientNodes.length,
    eventTimers: eventTimers.length,
    humActive: hum !== null,
    masterGain: master?.gain.value ?? 0,
    failure: audioFailure,
    spoken: [...spoken],
  };
}
