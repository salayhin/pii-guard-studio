/**
 * Thin layer over Tauri. Every function also works in a normal browser
 * (for `npm run dev` and tests), falling back to web APIs and localStorage.
 */
import type { ModelSpan } from '../engine';

export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const LS_KEY = 'pii-guard-studio-store';

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

export async function loadStore(): Promise<string | null> {
  if (isDesktop) return invoke<string | null>('store_load');
  return localStorage.getItem(LS_KEY);
}

export async function saveStore(data: string, encrypt: boolean): Promise<void> {
  if (isDesktop) return invoke('store_save', { data, encrypt });
  localStorage.setItem(LS_KEY, data);
}

export async function wipeStore(): Promise<void> {
  if (isDesktop) return invoke('store_wipe');
  localStorage.removeItem(LS_KEY);
}

/** Runs the bundled Model in Rust (ADR 0005). Off the main thread; loads the Model on first use. */
export async function findWithModel(text: string): Promise<ModelSpan[]> {
  if (!isDesktop) return []; // shortcut: the browser build (npm run dev) has no Model and finds nothing, fine while it is a dev tool only
  return invoke<ModelSpan[]>('ner_find', { text });
}

export async function currentUser(): Promise<string> {
  if (isDesktop) {
    try { return await invoke<string>('current_user'); } catch { /* fall through */ }
  }
  return 'local user';
}

/** "macos aarch64" and the like; "browser" outside the desktop app. */
export async function platformName(): Promise<string> {
  return isDesktop ? invoke<string>('platform') : 'browser';
}

export async function readClipboard(): Promise<string> {
  if (isDesktop) {
    const { readText } = await import('@tauri-apps/plugin-clipboard-manager');
    return (await readText()) ?? '';
  }
  return navigator.clipboard.readText();
}

export async function writeClipboard(text: string): Promise<void> {
  if (isDesktop) {
    const { writeText } = await import('@tauri-apps/plugin-clipboard-manager');
    return writeText(text);
  }
  return navigator.clipboard.writeText(text);
}

/** Saves a file. Desktop: native “Save as” dialog. Browser: download. Returns false if cancelled. */
export async function saveFile(name: string, data: string | Uint8Array, mime: string): Promise<boolean> {
  if (isDesktop) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeFile, writeTextFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({ defaultPath: name });
    if (!path) return false;
    if (typeof data === 'string') await writeTextFile(path, data);
    else await writeFile(path, data);
    return true;
  }
  const blob = new Blob([data as BlobPart], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return true;
}

/** Opens a file as raw bytes, so the caller picks the text encoding. Desktop: native dialog. Browser: file picker. */
export async function pickFile(ext: string[]): Promise<{ name: string; bytes: Uint8Array } | null> {
  if (isDesktop) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const { readFile } = await import('@tauri-apps/plugin-fs');
    const path = await open({ multiple: false, filters: [{ name: 'File', extensions: ext }] });
    if (!path || Array.isArray(path)) return null;
    return { name: path.split(/[\\/]/).pop()!, bytes: await readFile(path) };
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ext.map((e) => '.' + e).join(',');
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null);
    };
    input.click();
  });
}

export const CLIPBOARD_HOTKEY = 'CommandOrControl+Shift+M';

/** Registers the global “mask clipboard” hotkey (desktop only). */
export async function registerClipboardHotkey(handler: () => void): Promise<() => void> {
  if (!isDesktop) return () => {};
  const { register, unregister, isRegistered } = await import('@tauri-apps/plugin-global-shortcut');
  if (await isRegistered(CLIPBOARD_HOTKEY)) await unregister(CLIPBOARD_HOTKEY);
  await register(CLIPBOARD_HOTKEY, (e) => { if (e.state === 'Pressed') handler(); });
  return () => { void unregister(CLIPBOARD_HOTKEY); };
}

/** Listens for the tray menu's “Mask clipboard” item (desktop only). */
export async function onTrayMaskClipboard(handler: () => void): Promise<() => void> {
  if (!isDesktop) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen('tray-mask-clipboard', handler);
}

export async function setTrayVisible(visible: boolean): Promise<void> {
  if (isDesktop) await invoke('set_tray_visible', { visible });
}

export const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent);
export const modKey = isMac ? '⌘' : 'Ctrl';
