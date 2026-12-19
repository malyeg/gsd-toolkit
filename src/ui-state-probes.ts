// Observations of a job that the runner already walked. The probe never
// performs actions, reads storage, or puts observations in the DOM.
import { randomBytes } from 'node:crypto';

declare const document: any;
declare const window: any;
declare const getComputedStyle: any;

export interface StateQuestion { check: string; msg: string }

interface FieldState {
  key: string;
  kind: 'C15' | 'C16';
  value: string;
  empty: boolean;
  active: boolean;
}

interface Snapshot {
  fields: FieldState[];
  conflicting: boolean;
}

interface StatePage {
  evaluate(fn: (salt: string) => Promise<Snapshot>, salt: string): Promise<Snapshot>;
}

async function snapshot(salt: string): Promise<Snapshot> {
  const visible = (el: any) => {
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && style.visibility === 'visible' &&
      !el.closest('[aria-hidden="true"], [inert], [hidden]') && style.opacity !== '0';
  };
  // Compare summaries only where their explicit label points to the very
  // same element and they expose one comparable machine-readable value.
  // Visible text and label contents never leave the page.
  const summaries = new Map<string, { type: string; value: string }>();
  let conflicting = false;
  for (const el of document.querySelectorAll('output[aria-labelledby], [role="status"][aria-labelledby]')) {
    if (!visible(el)) continue;
    const label = el.getAttribute('aria-labelledby')?.trim();
    if (!label || /\s/.test(label) || !document.getElementById(label)) continue;
    const items = [...el.querySelectorAll('data[value], time[datetime]')].filter(visible);
    if (items.length !== 1) continue;
    const item = items[0];
    const type = item.tagName;
    const raw = type === 'DATA' ? item.getAttribute('value') : item.getAttribute('datetime');
    let value: string;
    if (type === 'DATA' && raw !== '' && Number.isFinite(Number(raw))) {
      value = String(Number(raw));
    } else if (type === 'TIME' && /^\d{4}-\d{2}-\d{2}$/.test(raw ?? '')) {
      value = raw;
    } else continue;
    const previous = summaries.get(label);
    if (previous && previous.type === type && previous.value !== value) conflicting = true;
    summaries.set(label, { type, value });
  }

  // A private per-walk salt means field names, URLs and input values
  // are only returned as opaque equality tokens. No raw contents or
  // accessible names are returned, and no tokens are written to reports.
  // SubtleCrypto is available in secure and loopback browser contexts.
  if (!window.crypto?.subtle) return { fields: [], conflicting };
  const token = async (parts: string[]) => {
    const bytes = new TextEncoder().encode(JSON.stringify([salt, ...parts]));
    const digest: ArrayBuffer = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  };
  const route = window.location.origin + window.location.pathname + window.location.hash.split('?')[0];
  const found: FieldState[] = [];
  const search = 'search, [role="search"]';
  const form = 'form, [role="form"], dialog, [role="dialog"]';
  for (const el of document.querySelectorAll('input, textarea, select')) {
    if (!visible(el) || el.disabled || el.readOnly || el.multiple) continue;
    if (/password|one-time-code|cc-|username/i.test(el.getAttribute('autocomplete') ?? '')) continue;
    const isSearch = (el.tagName === 'INPUT' && (el.type === 'search' || el.getAttribute('role') === 'searchbox')) ||
      !!el.closest(search);
    const container = el.closest(isSearch ? search + ', ' + form : form);
    if (!isSearch && !container) continue;
    if (el.tagName === 'INPUT' && !['text', 'search'].includes(el.type)) continue;
    if (el.tagName === 'SELECT' && !isSearch) continue;
    // A search field can have only an accessible name. Keep the identity
    // source separate so a label cannot collide with an unrelated id.
    const label = el.getAttribute('aria-labelledby')?.trim();
    const name = el.getAttribute('aria-label')?.trim();
    const identity = el.id ? 'id:' + el.id : el.name ? 'name:' + el.name
      : label ? 'labelledby:' + label : name ? 'label:' + name : '';
    if (!identity) continue;
    const scope = container?.id || container?.getAttribute('aria-labelledby') || container?.getAttribute('name') || '';
    const kind = isSearch ? 'C16' : 'C15';
    found.push({
      key: await token([route, scope, identity, kind, el.tagName]),
      kind,
      value: await token([el.value]),
      empty: el.value === '',
      active: document.activeElement === el,
    });
  }
  // A reused field name in distinct visible forms is ambiguous.
  const counts = new Map<string, number>();
  for (const field of found) counts.set(field.key, (counts.get(field.key) ?? 0) + 1);
  return { fields: found.filter(field => counts.get(field.key) === 1), conflicting };
}

/** Each job has independent observation state. Only an actual fill/select
 * followed by an observed absence and return can raise a state-loss question.
 * A deliberate save or discard can legitimately reset the field. */
export function createStateObserver(): (page: StatePage, action: string) => Promise<StateQuestion[]> {
  const salt = randomBytes(32).toString('hex');
  let previous = new Map<string, FieldState>();
  const edited = new Map<string, { before: string; after: string; absent: boolean; kind: FieldState['kind'] }>();
  let summaryReported = false;
  return async (page, action) => {
    const current = await page.evaluate(snapshot, salt);
    const fields = new Map(current.fields.map(field => [field.key, field]));
    const questions: StateQuestion[] = [];
    const losses = { C15: 0, C16: 0 };
    for (const [key, draft] of edited) {
      const field = fields.get(key);
      if (!field) {
        draft.absent = true;
        continue;
      }
      if (draft.absent && (field.value === draft.before || field.empty) && field.value !== draft.after) {
        if (action !== 'fill' && action !== 'select') losses[draft.kind]++;
        edited.delete(key);
      } else if (draft.absent || field.value !== draft.after) {
        // A changed value observed on return or before departure can be
        // intentional. Require fresh evidence of typing before watching again.
        edited.delete(key);
      }
    }
    if (action === 'fill' || action === 'select') {
      for (const field of current.fields) {
        const before = previous.get(field.key);
        if (!field.active || field.empty || !before || before.value === field.value) continue;
        edited.set(field.key, { before: before.value, after: field.value, absent: false, kind: field.kind });
      }
    }
    previous = fields;
    if (losses.C15) questions.push({ check: 'C15', msg: `${losses.C15} edited field(s) returned empty or to their earlier value after being out of view. Was the reset expected, for example after saving or discarding the draft?` });
    if (losses.C16) questions.push({ check: 'C16', msg: `${losses.C16} edited search/filter field(s) returned empty or to their earlier value after being out of view. Should the user's search or filter have been retained?` });
    if (current.conflicting && !summaryReported) {
      questions.push({ check: 'C17', msg: 'visible status/output summaries share an explicit label but expose different numeric values or dates. Do the summaries refer to the same state?' });
      summaryReported = true;
    }
    return questions;
  };
}
