import { onSettingsChange, settings } from './settings';

export type SceneId = 'silence' | 'elevator' | 'floor1' | 'floor2' | 'floor3' | 'floor4' | 'room';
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
let scene: SceneId = 'silence';
let ambientBus: GainNode | null = null;
let ambientNodes: Stoppable[] = [];
let eventTimers: number[] = [];
let hum: { oscillator: OscillatorNode; gain: GainNode } | null = null;
let voiceAudio: HTMLAudioElement | null = null;
let captionListener: CaptionListener | null = null;
let captionTimer = 0;
const spoken = new Set<string>();
let lastVoiceAt = -Infinity;
const VOICE_GAP_MS = 40000;

const createContext = (): AudioContext | null => {
  if (settings.muted) return null;
  if (!context) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
    master = context.createGain();
    master.gain.value = 0.72;
    master.connect(context.destination);
  }
  if (context.state === 'suspended') void context.resume();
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
    if (settings.muted || scene === 'silence') return;
    fn();
    eventTimers.push(window.setTimeout(run, (minSeconds + Math.random() * (maxSeconds - minSeconds)) * 1000));
  };
  eventTimers.push(window.setTimeout(run, (minSeconds + Math.random() * (maxSeconds - minSeconds)) * 1000));
};

const startAmbient = () => {
  stopAmbient();
  const c = createContext();
  const out = destination();
  if (!c || !out || scene === 'silence') return;
  ambientBus = c.createGain();
  ambientBus.gain.value = scene === 'elevator' ? 0.7 : 0.56;
  ambientBus.connect(out);

  if (scene === 'elevator') {
    oscillator('sine', 38, 0.008, ambientBus);
    oscillator('triangle', 61, 0.004, ambientBus);
  } else if (scene === 'floor1') {
    oscillator('sine', 52, 0.006, ambientBus);
    noiseSource(0.008, 420, ambientBus);
    scheduleEvent(() => { tone(1150, 0.035, 0.018, 'square'); window.setTimeout(() => tone(820, 0.03, 0.012, 'square'), 120); }, 3.5, 6.5);
    scheduleEvent(() => noiseBurst(0.38, 0.014, 900), 8, 15);
  } else if (scene === 'floor2') {
    oscillator('sine', 43, 0.005, ambientBus);
    noiseSource(0.012, 520, ambientBus);
    scheduleEvent(() => { tone(105, 0.12, 0.022, 'triangle', 72); window.setTimeout(() => tone(92, 0.11, 0.015, 'triangle', 65), 430); }, 7, 13);
    scheduleEvent(() => { tone(720, 0.8, 0.014, 'sine', 650); window.setTimeout(() => tone(720, 0.7, 0.01, 'sine', 650), 1300); }, 14, 24);
  } else if (scene === 'floor3') {
    oscillator('triangle', 47, 0.006, ambientBus);
    oscillator('sine', 71, 0.003, ambientBus);
    noiseSource(0.006, 760, ambientBus);
    scheduleEvent(() => noiseBurst(0.06, 0.02, 1700), 2.5, 5.2);
    scheduleEvent(() => tone(330, 0.42, 0.012, 'triangle', 225), 9, 16);
  } else if (scene === 'floor4') {
    oscillator('sine', 34, 0.007, ambientBus);
    noiseSource(0.017, 330, ambientBus);
    scheduleEvent(() => noiseBurst(1.5, 0.012, 250), 6, 12);
    scheduleEvent(() => { tone(88, 0.16, 0.013, 'sine', 62); window.setTimeout(() => tone(70, 0.14, 0.009, 'sine', 52), 520); }, 10, 18);
  } else if (scene === 'room') {
    oscillator('sine', 39, 0.003, ambientBus);
    noiseSource(0.004, 260, ambientBus);
  }
};

export function setScene(id: SceneId): void {
  if (scene === id) return;
  scene = id;
  if (!settings.muted) startAmbient();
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
  gain.gain.exponentialRampToValueAtTime(0.022, c.currentTime + 0.45);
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

export const buttonPress = (): void => tone(215, 0.075, 0.03, 'square', 118);
export const buttonRelease = (): void => tone(145, 0.055, 0.017, 'square', 90);
export const doorSlide = (): void => noiseBurst(1.15, 0.024, 260);
export const creak = (): void => { tone(102, 0.55, 0.018, 'sawtooth', 48); noiseBurst(0.55, 0.01, 410); };
export const ghostSfx = (): void => { tone(180, 1.8, 0.012, 'sine', 54); noiseBurst(1.6, 0.014, 620); };

export function buzz(strength = 1): void {
  tone(130 + Math.random() * 32, 0.18 + Math.random() * 0.12, 0.025 * strength, 'square', 72);
}

export function ding(): void {
  tone(880, 1.1, 0.05, 'sine', 875);
  window.setTimeout(() => tone(1320, 0.75, 0.018, 'sine', 1315), 45);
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
  utterance.volume = 0.62;
  window.speechSynthesis.speak(utterance);
  return true;
};

const assetVoice = (line: VoiceLine) => {
  if (!line.asset) return false;
  voiceAudio?.pause();
  const audio = new Audio(line.asset);
  audio.volume = 0.62;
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
    if (settings.muted) return false;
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
    voiceAudio?.pause();
    voiceAudio = null;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (master && context) master.gain.setTargetAtTime(0.0001, context.currentTime, 0.03);
  } else {
    const c = createContext();
    if (master && c) master.gain.setTargetAtTime(0.72, c.currentTime, 0.03);
    startAmbient();
  }
});

export function debug() {
  return {
    scene,
    muted: settings.muted,
    context: context?.state ?? 'not-created',
    ambientActive: ambientNodes.length > 0,
    humActive: hum !== null,
    spoken: [...spoken],
  };
}
