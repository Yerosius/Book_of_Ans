import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PWAInstallSnapshot {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
}

let initialized = false;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedState = false;
let iosState = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function getSnapshot(): PWAInstallSnapshot {
  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled: installedState,
    isIOS: iosState,
  };
}

function ensurePWAListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  installedState =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  const ua = window.navigator.userAgent.toLowerCase();
  const isTouchMac =
    window.navigator.platform === 'MacIntel' && (window.navigator.maxTouchPoints ?? 0) > 1;
  iosState = /iphone|ipad|ipod/.test(ua) || isTouchMac;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    installedState = true;
    deferredPrompt = null;
    notifyListeners();
  });
}

if (typeof window !== 'undefined') {
  ensurePWAListeners();
}

export async function triggerPWAInstall(): Promise<boolean> {
  const promptEvent = deferredPrompt;
  if (!promptEvent) return false;
  // A BeforeInstallPromptEvent can only be prompted once regardless of outcome
  deferredPrompt = null;
  notifyListeners();
  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      installedState = true;
      notifyListeners();
      return true;
    }
  } catch {
    // Ignore transient browser prompt cancellation errors
  }
  return false;
}

export function usePWAInstall() {
  const [snapshot, setSnapshot] = useState<PWAInstallSnapshot>(() => {
    ensurePWAListeners();
    return getSnapshot();
  });

  useEffect(() => {
    ensurePWAListeners();
    const handleChange = () => setSnapshot(getSnapshot());
    listeners.add(handleChange);
    handleChange();
    return () => {
      listeners.delete(handleChange);
    };
  }, []);

  return {
    ...snapshot,
    install: triggerPWAInstall,
  };
}

