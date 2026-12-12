import { useSyncExternalStore } from 'react';
import {
  applyMask, defaultProfiles, detect, upgradeProfile, detectLanguage, halfWidth, manualDetection, restore, riskScore, SAMPLE_EN, SAMPLE_JA, shouldMask,
  type Detection, type MaskMode, type MaskResult, type ModelSpan, type PiiType, type Profile, type Region, type TextLang, type UiLang,
} from '../engine';
import { hashPassword, randomHex, safeEqual, sha256Hex } from '../lib/crypto';
import { translate, type MsgKey } from '../lib/i18n';
import { currentUser, findWithModel, isDesktop, loadStore, pickFile, readClipboard, saveFile, saveStore, setTrayVisible, wipeStore, writeClipboard } from '../lib/platform';

// ---------- Types ----------

export type Screen = 'workspace' | 'history' | 'review' | 'rules' | 'audit' | 'dashboard' | 'settings';
export type AutoDelete = '24h' | '7d' | '30d' | 'never';

export interface Settings {
  uiLang: UiLang;
  theme: 'light' | 'dark' | 'system';
  hour12: boolean;
  /** IANA name such as "Asia/Tokyo"; empty follows the system. */
  timeZone: string;
  storeOriginal: boolean;
  encrypt: boolean;
  autoDelete: AutoDelete;
  lock: { mode: 'none' | 'password'; salt?: string; hash?: string; idleMinutes: number };
  vault: { enabled: boolean; salt?: string; hash?: string };
  tray: boolean;
  regions: Region[];
  activeProfileId: string;
  threshold: number;
  mode: MaskMode;
  fake: boolean;
}

export interface ScanRecord {
  id: string;
  at: number;
  lang: TextLang;
  profileId: string;
  profileName: string;
  mode: MaskMode;
  fake: boolean;
  chars: number;
  maskedChars: number;
  total: number;
  counts: Partial<Record<PiiType, number>>;
  ms: number;
  masked: string;
  original?: string;
  risk: number;
  source: 'workspace' | 'clipboard' | 'file';
}

export type AuditAction =
  | 'masked' | 'reviewed' | 'copied' | 'clipboard' | 'rule' | 'profile' | 'settings'
  | 'history_cleared' | 'auto_deleted' | 'restored' | 'exported' | 'data_deleted' | 'unlock' | 'model_failed';

export interface AuditEntry {
  id: string;
  at: number;
  user: string;
  action: AuditAction;
  detail: string;
  profile: string;
  entities: number | null;
  outputHash: string | null;
  prevHash: string;
  hash: string;
}

export interface VaultEntry { scanId: string; masked: string; restoreList: [string, string][] }

export interface Persisted {
  version: 1;
  settings: Settings;
  profiles: Profile[];
  scans: ScanRecord[];
  audit: AuditEntry[];
  vault: VaultEntry[];
}

export interface Current {
  text: string;
  scannedText: string | null;
  detections: Detection[];
  /** manual overrides by detection id: true = mask, false = keep */
  overrides: Record<string, boolean>;
  result: MaskResult | null;
  ms: number | null;
  at: number | null;
  scanId: string | null;
  lang: TextLang | null;
  maskedOnly?: string; // history entry opened without original text
  /** The Profile uses the Model but it could not run: the error. The result is Rules only. */
  modelFailed?: string;
  /** The Model was asked for this result (it may have failed: see `modelFailed`). */
  modelRan?: boolean;
}

export interface Toast { id: number; text: string; kind: 'ok' | 'err' }

export interface AppState extends Persisted {
  ready: boolean;
  screen: Screen;
  current: Current;
  /** The file the Workspace text came from. Kept outside `current`, which previews and Masks rebuild, and never saved. */
  file?: { name: string; ext: string; crlf: boolean };
  user: string;
  locked: boolean;
  paletteOpen: boolean;
  /** Mask text is waiting for the Model. */
  modelBusy: boolean;
  /** The Model's failure is already in the Audit log this session. */
  modelFailureAudited: boolean;
  toasts: Toast[];
  now: number;
}

// ---------- Defaults ----------

function defaultSettings(): Settings {
  const ja = typeof navigator !== 'undefined' && navigator.language?.startsWith('ja');
  return {
    uiLang: ja ? 'ja' : 'en', theme: 'light', hour12: true, timeZone: '', storeOriginal: false, encrypt: true, autoDelete: '30d',
    lock: { mode: 'none', idleMinutes: 10 }, vault: { enabled: false }, tray: true,
    regions: ['JP', 'US', 'EU', 'UK'], activeProfileId: 'gdpr', threshold: 0.7, mode: 'label', fake: false,
  };
}

function emptyCurrent(text = ''): Current {
  return { text, scannedText: null, detections: [], overrides: {}, result: null, ms: null, at: null, scanId: null, lang: null };
}

function initialPersisted(): Persisted {
  return { version: 1, settings: defaultSettings(), profiles: defaultProfiles(), scans: [], audit: [], vault: [] };
}

// ---------- Store core ----------

let state: AppState = {
  ...initialPersisted(), ready: false, screen: 'workspace', current: emptyCurrent(),
  user: 'local user', locked: false, paletteOpen: false, modelBusy: false, modelFailureAudited: false, toasts: [], now: Date.now(),
};
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** True when the saved store could not be read: saving would overwrite it with empty state. */
let saveBlocked = false;

function persistedPart(s: AppState): Persisted {
  return { version: 1, settings: s.settings, profiles: s.profiles, scans: s.scans, audit: s.audit, vault: s.vault };
}

function set(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>), persist = true) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
  if (persist && state.ready && saveBlocked) toast(t('t_load_failed'), 'err');
  else if (persist && state.ready) {
    if (saveTimer) clearTimeout(saveTimer);
    // shortcut: the whole store (audit log included) is rewritten on every change, upgrade to append-only files past ~10k audit entries.
    saveTimer = setTimeout(() => {
      saveStore(JSON.stringify(persistedPart(state)), state.settings.encrypt).catch((e) => toast(t('t_save_failed', { e: String(e) }), 'err'));
    }, 300);
  }
}

export function getState(): AppState { return state; }

export function useApp<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => selector(state));
}

export function t(key: MsgKey, params?: Record<string, string | number>): string {
  return translate(state.settings.uiLang, key, params);
}

export function useT() {
  const lang = useApp((s) => s.settings.uiLang);
  return (key: MsgKey, params?: Record<string, string | number>) => translate(lang, key, params);
}

export function activeProfile(s: AppState = state): Profile {
  return s.profiles.find((p) => p.id === s.settings.activeProfileId) ?? s.profiles[0];
}

// ---------- Toasts ----------

let toastId = 0;
export function toast(text: string, kind: Toast['kind'] = 'ok') {
  const id = ++toastId;
  set((s) => ({ toasts: [...s.toasts, { id, text, kind }] }), false);
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }), false), 3200);
}

// ---------- Audit ----------

const GENESIS = '0'.repeat(64);

function auditHash(e: Omit<AuditEntry, 'hash'>): string {
  return sha256Hex([e.prevHash, e.id, e.at, e.user, e.action, e.detail, e.profile, e.entities ?? '', e.outputHash ?? ''].join('|'));
}

export function audit(action: AuditAction, detail: string, extra: { entities?: number | null; outputHash?: string | null; profile?: string } = {}) {
  set((s) => {
    const prevHash = s.audit.length ? s.audit[s.audit.length - 1].hash : GENESIS;
    const base = {
      id: randomHex(8), at: Date.now(), user: s.user, action, detail,
      profile: extra.profile ?? activeProfile(s).name, entities: extra.entities ?? null, outputHash: extra.outputHash ?? null, prevHash,
    };
    return { audit: [...s.audit, { ...base, hash: auditHash(base) }] };
  });
}

/** Returns -1 if the chain is intact, else the index of the first broken entry. */
export function verifyAudit(entries: AuditEntry[] = state.audit): number {
  let prev = GENESIS;
  for (let i = 0; i < entries.length; i++) {
    const { hash, ...rest } = entries[i];
    if (rest.prevHash !== prev || auditHash(rest) !== hash) return i;
    prev = hash;
  }
  return -1;
}

// ---------- Scanning ----------

function scanText(text: string, profile: Profile, s: AppState, model?: ModelSpan[]) {
  const t0 = performance.now();
  const detections = detect(text, { profile, regions: s.settings.regions, threshold: s.settings.threshold, model });
  const result = applyMask(text, detections, { mode: s.settings.mode, uiLang: s.settings.uiLang, profile, fake: s.settings.fake });
  const ms = performance.now() - t0;
  return { detections, result, ms };
}

function recordScan(text: string, result: MaskResult, ms: number, source: ScanRecord['source'], s: AppState): ScanRecord {
  const profile = activeProfile(s);
  return {
    id: randomHex(8), at: Date.now(), lang: detectLanguage(text), profileId: profile.id, profileName: profile.name,
    mode: s.settings.mode, fake: s.settings.fake, chars: result.chars, maskedChars: result.maskedChars, total: result.total,
    counts: result.counts, ms, masked: result.masked, original: s.settings.storeOriginal ? text : undefined,
    risk: riskScore(result.counts), source,
  };
}

function vaultFor(scan: ScanRecord, result: MaskResult, s: AppState): VaultEntry[] {
  if (!s.settings.vault.enabled || !result.restoreList.length) return s.vault;
  return [...s.vault.filter((v) => v.scanId !== scan.id), { scanId: scan.id, masked: result.masked, restoreList: result.restoreList }];
}

let masking: Promise<void> | null = null;

/** Workspace “Mask text”. Runs the Model first when the active Profile uses it (ADR 0005). While one runs, returns it. */
export function maskCurrent(textArg?: string): Promise<void> {
  masking ??= maskNow(textArg).finally(() => { masking = null; });
  return masking;
}

/** Runs the Model when the Profile uses it. A failure never stops masking: the caller masks with Rules and shows `failed`. */
async function runModel(text: string, profile: Profile): Promise<{ model?: ModelSpan[]; failed?: string }> {
  if (!profile.model) return {};
  set({ modelBusy: true }, false);
  try {
    return { model: await findWithModel(text) };
  } catch (e) {
    if (!state.modelFailureAudited) {
      set({ modelFailureAudited: true }, false);
      audit('model_failed', `Model could not run, Rules only: ${String(e)}`);
    }
    return { failed: String(e) };
  } finally {
    set({ modelBusy: false }, false);
  }
}

async function maskNow(textArg?: string) {
  const text = textArg ?? state.current.text;
  if (!text.trim()) return;
  const profile = activeProfile();
  const { model, failed } = await runModel(text, profile);
  const s = state;
  const { detections, result, ms } = scanText(text, profile, s, model);
  const rec = recordScan(text, result, ms, s.file ? 'file' : 'workspace', s);
  set({
    current: { text, scannedText: text, detections, overrides: {}, result, ms, at: rec.at, scanId: rec.id, lang: rec.lang, modelFailed: failed, modelRan: profile.model },
    scans: [rec, ...s.scans],
    vault: vaultFor(rec, result, s),
  });
  audit('masked', `${s.file ? 'File' : 'Workspace'} · ${rec.lang.toUpperCase()} · ${rec.chars} chars`, { entities: rec.total, outputHash: sha256Hex(rec.masked) });
}

/** Re-applies the current detections and mask settings to the current scan, its history entry and its vault entry. */
export function remaskCurrent(): MaskResult | null {
  const s = state;
  const c = s.current;
  if (!c.scannedText || c.scannedText !== c.text) return null;
  const profile = activeProfile(s);
  const result = applyMask(c.text, c.detections, { mode: s.settings.mode, uiLang: s.settings.uiLang, profile, fake: s.settings.fake });
  const scans = s.scans.map((r) => (r.id === c.scanId ? { ...r, masked: result.masked, mode: s.settings.mode, fake: s.settings.fake, total: result.total, counts: result.counts, maskedChars: result.maskedChars, risk: riskScore(result.counts) } : r));
  const rec = scans.find((r) => r.id === c.scanId);
  set({ current: { ...c, result }, scans, vault: rec ? vaultFor(rec, result, s) : s.vault });
  return result;
}

/** Live highlight while typing: scans the current text without writing history or audit. "Mask text" records it. */
export function previewCurrent() {
  const s = state;
  const text = s.current.text;
  if (text === s.current.scannedText || s.current.maskedOnly) return; // already scanned, or opened from history without its original
  if (!text.trim()) { set({ current: emptyCurrent(text) }, false); return; }
  const { detections, result, ms } = scanText(text, activeProfile(s), s);
  set({ current: { ...emptyCurrent(text), scannedText: text, detections, result, ms, lang: detectLanguage(text) } }, false);
}

export function setText(text: string) {
  set((s) => ({ current: { ...s.current, text, maskedOnly: undefined } }), false);
}

export function clearCurrent() {
  set({ current: emptyCurrent(), file: undefined }, false);
}

export const FILE_EXTS = ['txt', 'csv', 'log', 'md', 'tsv'];

/** Workspace “Open file”: loads a text file as the Workspace text. */
export async function openFile() {
  const f = await pickFile(FILE_EXTS);
  if (!f) return;
  await masking; // a running Mask would overwrite the opened text with its result
  if (f.bytes.length > 1024 * 1024) { toast(t('t_file_too_big'), 'err'); return; } // the live preview and Model would stall the UI
  const dot = f.name.lastIndexOf('.');
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(f.bytes); } catch {
    // Garbled text would hide its personal data from detection, so refuse anything that isn't UTF-8 or Shift_JIS.
    try { text = new TextDecoder('shift_jis', { fatal: true }).decode(f.bytes); } catch { toast(t('t_file_unreadable'), 'err'); return; }
  }
  const crlf = text.includes('\r\n');
  text = text.replace(/\r\n/g, '\n'); // the textarea drops CR on edit; keep the text LF-only so Save never writes \r\r\n
  set({ current: emptyCurrent(text), file: { name: dot > 0 ? f.name.slice(0, dot) : f.name, ext: dot > 0 ? f.name.slice(dot + 1).toLowerCase() : 'txt', crlf } }, false);
}

export function openScan(id: string) {
  const rec = state.scans.find((r) => r.id === id);
  if (!rec) return;
  if (rec.original) {
    const profile = state.profiles.find((p) => p.id === rec.profileId) ?? activeProfile();
    const detections = detect(rec.original, { profile, regions: state.settings.regions, threshold: state.settings.threshold });
    const result = applyMask(rec.original, detections, { mode: rec.mode, uiLang: state.settings.uiLang, profile, fake: rec.fake });
    set({ screen: 'workspace', file: undefined, current: { text: rec.original, scannedText: rec.original, detections, overrides: {}, result, ms: rec.ms, at: rec.at, scanId: rec.id, lang: rec.lang } }, false);
  } else {
    set({ screen: 'workspace', file: undefined, current: { ...emptyCurrent(), ms: rec.ms, at: rec.at, scanId: rec.id, lang: rec.lang, maskedOnly: rec.masked } }, false);
  }
}

/** The active Profile uses the Model but the current result was found without asking it (edited, opened from History, Profile switched). */
export function modelStale(s: AppState = state): boolean {
  return !!activeProfile(s).model && !!s.current.result && !s.current.modelRan;
}

/** The masked text for Copy and Save, with the Model's result in it. */
async function maskedOutput() {
  await masking; // a running Mask text: using the Rules-only preview now would leak what the Model finds
  // A live preview has no history entry yet: copying it counts as masking it. A stale result would leak what the Model finds.
  if (state.current.result && (!state.current.scanId || modelStale())) await maskCurrent();
  const r = state.current.result;
  return { r, text: r?.masked ?? state.current.maskedOnly, failed: r && state.current.modelFailed };
}

export async function copyMasked() {
  const { r, text, failed } = await maskedOutput();
  if (!text) return;
  await writeClipboard(text);
  toast(failed ? `${t('t_copied')} ${t('t_model_failed', { e: failed })}` : t('t_copied'), failed ? 'err' : 'ok');
  audit('copied', `Copied masked text · ${text.length} chars`, { entities: r?.total ?? null, outputHash: sha256Hex(text) });
}

/** Workspace “Save masked file”: same extension as the opened file, else masked.txt. */
export async function saveMaskedFile() {
  const { r, text, failed } = await maskedOutput();
  if (!text) return;
  const f = state.file;
  const name = f ? `${f.name}.masked.${f.ext}` : 'masked.txt';
  const out = (f?.ext === 'csv' ? '\uFEFF' : '') + (f?.crlf ? text.replace(/\n/g, '\r\n') : text); // BOM: Excel reads the CSV as UTF-8
  if (!(await saveFile(name, out, 'text/plain'))) return;
  toast(failed ? `${t('t_saved')} ${t('t_model_failed', { e: failed })}` : t('t_saved'), failed ? 'err' : 'ok');
  audit('exported', `Masked file · ${text.length} chars`, { entities: r?.total ?? null, outputHash: sha256Hex(out) });
}

// ---------- Review ----------

function recomputeKept(c: Current, profile: Profile, threshold: number): Detection[] {
  return c.detections.map((d) => {
    if (d.id in c.overrides) return { ...d, kept: c.overrides[d.id] };
    return { ...d, kept: d.manual ? true : shouldMask(d, profile, threshold) };
  });
}

export function reviewSetThreshold(threshold: number) {
  set((s) => ({ settings: { ...s.settings, threshold }, current: { ...s.current, overrides: {}, detections: recomputeKept({ ...s.current, overrides: {} }, activeProfile(s), threshold) } }));
}

export function reviewToggle(id: string) {
  set((s) => {
    const d = s.current.detections.find((x) => x.id === id);
    if (!d) return {};
    const overrides = { ...s.current.overrides, [id]: !d.kept };
    return { current: { ...s.current, overrides, detections: s.current.detections.map((x) => (x.id === id ? { ...x, kept: !d.kept } : x)) } };
  }, false);
}

export function reviewAddManual(start: number, end: number) {
  set((s) => {
    const c = s.current;
    if (end <= start) return {};
    const kept = c.detections.filter((d) => !(d.start < end && d.end > start));
    const det = manualDetection(c.text, start, end);
    return { current: { ...c, detections: [...kept, det].sort((a, b) => a.start - b.start) } };
  }, false);
}

export function reviewRemoveManual(id: string) {
  set((s) => ({ current: { ...s.current, detections: s.current.detections.filter((d) => d.id !== id) } }), false);
}

/** One menu for how masked items look: Fake data replaces the style, and picking a style turns it off. */
export function setMaskStyle(style: MaskMode | 'fake') {
  updateSettings(style === 'fake' ? { fake: true } : { mode: style, fake: false });
}

export function reviewApply() {
  const c = state.current;
  const result = remaskCurrent();
  if (!result) return;
  const unmasked = c.detections.filter((d) => !d.kept).length;
  const manual = c.detections.filter((d) => d.manual).length;
  set({ screen: 'workspace' }, false);
  audit('reviewed', `Kept ${unmasked} as is · ${manual} manual`, { entities: result.total, outputHash: sha256Hex(result.masked) });
  toast(t('rv_applied'));
}

// ---------- Clipboard hotkey ----------

export async function maskClipboard() {
  let text = '';
  try { text = await readClipboard(); } catch { /* ignore */ }
  if (!text.trim()) { toast(t('t_clip_empty'), 'err'); return; }
  const { model, failed } = await runModel(text, activeProfile());
  const s = state;
  const { result, ms } = scanText(text, activeProfile(s), s, model);
  await writeClipboard(result.masked);
  const rec = recordScan(text, result, ms, 'clipboard', s);
  set({ scans: [rec, ...s.scans], vault: vaultFor(rec, result, s) });
  audit('clipboard', `Clipboard hotkey · ${rec.lang.toUpperCase()} · ${rec.chars} chars`, { entities: rec.total, outputHash: sha256Hex(rec.masked) });
  const done = t('t_clip_masked', { n: result.total });
  toast(failed ? `${done} ${t('t_model_failed', { e: failed })}` : done, failed ? 'err' : 'ok');
}

// ---------- Navigation, settings, profiles ----------

export function go(screen: Screen) { set({ screen, paletteOpen: false }, false); }
export function setPalette(open: boolean) { set({ paletteOpen: open }, false); }

export function updateSettings(patch: Partial<Settings>, auditDetail?: string) {
  set((s) => ({
    settings: { ...s.settings, ...patch },
    // Turning a privacy setting off also removes what it already stored.
    scans: patch.storeOriginal === false ? s.scans.map((r) => ({ ...r, original: undefined })) : s.scans,
    vault: patch.vault?.enabled === false ? [] : s.vault,
  }));
  if ('tray' in patch) void setTrayVisible(!!patch.tray);
  if (auditDetail) audit('settings', auditDetail);
  if ('uiLang' in patch || 'mode' in patch || 'fake' in patch) remaskCurrent();
}

export function setActiveProfile(id: string) {
  const p = state.profiles.find((x) => x.id === id);
  if (!p) return;
  updateSettings({ activeProfileId: id });
  audit('profile', `Active profile → ${p.name}`, { profile: p.name });
  // Re-scan with the new Profile; the recorded scan keeps the old one, and Copy records the new result.
  if (!state.current.maskedOnly) { set((s) => ({ current: { ...s.current, scannedText: null } }), false); previewCurrent(); }
}

export function updateProfile(id: string, fn: (p: Profile) => Profile, auditDetail: string) {
  set((s) => ({ profiles: s.profiles.map((p) => (p.id === id ? fn(p) : p)) }));
  const p = state.profiles.find((x) => x.id === id);
  audit('rule', auditDetail, { profile: p?.name });
}

export function addProfile(profile: Profile) {
  set((s) => ({ profiles: [...s.profiles, profile], settings: { ...s.settings, activeProfileId: profile.id } }));
  audit('profile', `Profile created: ${profile.name}`, { profile: profile.name });
}

export function deleteProfile(id: string) {
  const p = state.profiles.find((x) => x.id === id);
  if (!p || p.builtIn) return;
  set((s) => ({ profiles: s.profiles.filter((x) => x.id !== id), settings: { ...s.settings, activeProfileId: s.settings.activeProfileId === id ? 'gdpr' : s.settings.activeProfileId } }));
  audit('profile', `Profile deleted: ${p.name}`, { profile: p.name });
}

// ---------- History ----------

export function clearHistory() {
  const n = state.scans.length;
  set({ scans: [], vault: [] });
  audit('history_cleared', `${n} scans deleted`);
}

const AGE: Record<AutoDelete, number> = { '24h': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5, never: Infinity };

export function runAutoDelete() {
  const limit = AGE[state.settings.autoDelete];
  if (!isFinite(limit)) return;
  const cutoff = Date.now() - limit;
  const old = state.scans.filter((r) => r.at < cutoff);
  if (!old.length) return;
  const ids = new Set(old.map((r) => r.id));
  set((s) => ({ scans: s.scans.filter((r) => !ids.has(r.id)), vault: s.vault.filter((v) => !ids.has(v.scanId)) }));
  audit('auto_deleted', `History older than ${state.settings.autoDelete} · ${old.length} scans`);
}

export async function deleteAllData() {
  await wipeStore();
  saveBlocked = false; // the unreadable store is gone, so saving is safe again
  const fresh = initialPersisted();
  fresh.settings.uiLang = state.settings.uiLang;
  set({ ...fresh, current: emptyCurrent(), file: undefined, locked: false });
  audit('data_deleted', 'All local data deleted');
  toast(t('t_deleted'));
}

// ---------- Lock & vault passwords ----------

export async function setLockPassword(password: string) {
  const salt = randomHex(16);
  const hash = await hashPassword(password, salt);
  updateSettings({ lock: { ...state.settings.lock, mode: 'password', salt, hash } }, 'App lock: password set');
}

export async function tryUnlock(password: string): Promise<boolean> {
  const { salt, hash } = state.settings.lock;
  if (!salt || !hash) return false;
  const ok = safeEqual(await hashPassword(password, salt), hash);
  if (ok) { set({ locked: false }, false); audit('unlock', 'App unlocked'); }
  return ok;
}

export function lockNow() {
  if (state.settings.lock.mode === 'password' && state.settings.lock.hash) set({ locked: true }, false);
}

export async function setVaultPassword(password: string) {
  const salt = randomHex(16);
  const hash = await hashPassword(password, salt);
  updateSettings({ vault: { enabled: true, salt, hash } }, 'Reversible masking on');
}

/**
 * Restores pasted text from the vault entry it most likely came from: the scan whose output it is, otherwise the
 * scan with the most of its replacements in the text. Token numbers restart in every scan, so ties are common:
 * the newest scan wins and its time is returned so the user can check it.
 */
export function restoreFromVault(text: string, vault: VaultEntry[] = state.vault): { text: string; hits: number; at?: number } | null {
  const flat = halfWidth(text);
  let best: VaultEntry | undefined, bestRank = 0, bestHits = 0;
  for (const v of vault) { // oldest first, so ">=" keeps the newest on a tie
    const hits = new Set(v.restoreList.map(([r]) => halfWidth(r)).filter((r) => flat.includes(r))).size;
    const rank = hits && v.masked === text ? Infinity : hits;
    if (rank && rank >= bestRank) { best = v; bestRank = rank; bestHits = hits; }
  }
  if (!best) return null;
  return { text: restore(text, best.restoreList), hits: bestHits, at: state.scans.find((r) => r.id === best!.scanId)?.at };
}

export async function checkVaultPassword(password: string): Promise<boolean> {
  const { salt, hash } = state.settings.vault;
  if (!salt || !hash) return false;
  return safeEqual(await hashPassword(password, salt), hash);
}

// ---------- Startup ----------

/** Types the saved built-in lacks (Organization, Location) come from its default, not off. */
function builtInDefaults(p: Profile, d: Profile | undefined): Profile {
  return { ...p, model: d?.model, types: { ...d?.types, ...p.types } as Profile['types'] };
}

export async function init() {
  const user = await currentUser();
  let loaded: Persisted | null = null;
  try {
    const raw = await loadStore();
    if (raw) loaded = JSON.parse(raw) as Persisted;
  } catch (e) {
    console.error('Could not read the store', e);
    saveBlocked = true;
  }
  const base = initialPersisted();
  const persisted: Persisted = loaded
    ? { ...base, ...loaded, profiles: (loaded.profiles ?? base.profiles).map((p) => upgradeProfile(
      // Built-ins saved before the Model existed take its default (GDPR and HIPAA on), with its Organization and Location types.
      p.builtIn && p.model === undefined ? builtInDefaults(p, base.profiles.find((d) => d.id === p.id)) : p)), settings: { ...base.settings, ...loaded.settings, lock: { ...base.settings.lock, ...loaded.settings?.lock }, vault: { ...base.settings.vault, ...loaded.settings?.vault } } }
    : base;
  const { mode, hash } = persisted.settings.lock;
  set({ ...persisted, user, ready: true, locked: mode === 'password' && !!hash, current: emptyCurrent() }, false);
  if (saveBlocked) toast(t('t_load_failed'), 'err');
  // First launch: show a scanned sample so the app is not empty.
  else if (!loaded) void maskCurrent(persisted.settings.uiLang === 'ja' ? SAMPLE_JA : SAMPLE_EN);
  runAutoDelete();
  if (isDesktop) void setTrayVisible(persisted.settings.tray);
  setInterval(() => set({ now: Date.now() }, false), 1000);
  setInterval(runAutoDelete, 60 * 60 * 1000);
}

export const __test = { set, emptyCurrent, initialPersisted };
