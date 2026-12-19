// Read-only layout probes for walked steps. These functions are serialized by
// Playwright and run in the document. Only counts and distances leave it.
declare const document: any;
declare const window: any;
declare const getComputedStyle: any;

export interface LayoutQuestion { check: string; msg: string }

export function rememberAction(node: any): void {
  const visible = (el: any) => el.getBoundingClientRect().width > 0 &&
    el.getBoundingClientRect().height > 0 && getComputedStyle(el).visibility === 'visible';
  const row = node.closest('tr, [role="row"]');
  const table = row?.closest('table, [role="table"], [role="grid"]');
  window.__gsdtLayoutAction = {
    node, row, table,
    fields: new Set([...document.querySelectorAll('input, textarea, select, [role="textbox"], [role="combobox"], [contenteditable="true"]')].filter(visible)),
  };
}

export function inspectLayout(action = 'start'): LayoutQuestion[] {
  const questions: LayoutQuestion[] = [];
  const visible = (el: any) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility === 'visible';
  };
  const dialog = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]';
  const fields = 'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select, [role="textbox"], [role="combobox"], [contenteditable="true"]';
  const actions = 'button, input[type="submit"], [role="button"]';
  // Inspect actual keyboard navigation, without injecting extra key presses.
  if (action === 'press') {
    const focus = document.activeElement;
    const modal = [...document.querySelectorAll('dialog:modal, [aria-modal="true"]')].filter(visible).pop();
    if (modal && !modal.contains(focus)) {
      questions.push({ check: 'C18', msg: 'keyboard focus is outside the visible modal. Can the task be completed by keyboard?' });
    } else if (focus && focus !== document.body && visible(focus)) {
      const box = focus.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!hit || (!focus.contains(hit) && !hit.contains(focus))) {
        questions.push({ check: 'C18', msg: 'the center of the focused control is off screen or covered after a key press. Is keyboard focus visible?' });
      }
    }
  }
  if (action === 'start') {
    const root = document.documentElement;
    const content = document.querySelector('main, [role="main"]') ?? document.body;
    if (/^(ar|he|fa|ur|ps|yi|dv)(-|$)/i.test(root.lang) && getComputedStyle(content).direction !== 'rtl') {
      questions.push({ check: 'C19', msg: 'the page declares a right-to-left language but its main content flows left to right. Check the reading order and alignment.' });
    }
  }
  const before = window.__gsdtLayoutAction;
  delete window.__gsdtLayoutAction;
  const height = window.innerHeight;
  if (before?.table?.isConnected && before.row?.isConnected && visible(before.row) && visible(before.table)) {
    const row = before.row.getBoundingClientRect();
    const table = before.table.getBoundingClientRect();
    for (const form of document.querySelectorAll('form, [role="form"]')) {
      if (!visible(form) || form.closest(dialog) || before.table.contains(form)) continue;
      const inputs = [...form.querySelectorAll(fields)].filter(visible);
      const box = form.getBoundingClientRect();
      const gap = box.top - row.bottom;
      if (inputs.length < 1 || inputs.length > 8 || inputs.every((el) => before.fields.has(el)) ||
          box.height > height || box.top < table.bottom - 8 || gap < height * 0.65 ||
          ![...form.querySelectorAll(actions)].some(visible)) continue;
      questions.push({ check: 'C12', msg: `a row action opened a short form (${inputs.length} fields) ${Math.round(gap)}px below the row and after its table. Could editing happen near the row?` });
      break;
    }
  }
  // The first option and the action following a tall group need to be
  // traversed separately. Exclude groups whose following action is pinned.
  const reportedGroups = window.__gsdtReportedOptionGroups ??= new WeakSet();
  for (const group of document.querySelectorAll('fieldset, [role="radiogroup"]')) {
    if (!visible(group) || reportedGroups.has(group)) continue;
    // Composite widgets can render both a visible radio and a hidden native
    // form proxy occupying the same area. Count the choices the user can see.
    const choices = [...group.querySelectorAll('input[type="radio"], [role="radio"], [role="option"]')]
      .filter((el) => visible(el) && !el.closest('[aria-hidden="true"]'));
    if (choices.length < 12) continue;
    const boxes = choices.map((el: any) => el.getBoundingClientRect());
    const top = Math.min(...boxes.map((box: any) => box.top));
    const bottom = Math.max(...boxes.map((box: any) => box.bottom));
    const span = bottom - top;
    if (span < height * 1.5) continue;
    const container = group.closest('form, [role="form"]') ?? group.parentElement;
    const following = [...container.querySelectorAll(actions)].find((el: any) => {
      if (!visible(el) || group.contains(el)) return false;
      for (let parent = el; parent && parent !== container; parent = parent.parentElement) {
        if (['fixed', 'sticky'].includes(getComputedStyle(parent).position)) return false;
      }
      return el.getBoundingClientRect().top >= bottom - 8;
    });
    if (!following) continue;
    const gap = following.getBoundingClientRect().top - top;
    reportedGroups.add(group);
    questions.push({ check: 'C13', msg: `${choices.length} options span ${Math.round(span)}px; the following action is ${Math.round(gap)}px below the group's start. Could the options and action be easier to reach?` });
    break;
  }

  const node = before?.node;
  if (node?.isConnected && visible(node)) {
    const box = node.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    if (x >= 0 && x < window.innerWidth && y >= 0 && y < height) {
      const hit = document.elementFromPoint(x, y);
      if (hit && !node.contains(hit) && !hit.contains(node) && !hit.closest(dialog)) {
        for (let el = hit; el && !el.contains(node); el = el.parentElement) {
          if (getComputedStyle(el).position !== 'fixed') continue;
          questions.push({ check: 'C14', msg: 'a fixed overlay now covers the center of the control just operated. Can the user still reach it and see its result?' });
          break;
        }
      }
    }
  }
  return questions;
}
