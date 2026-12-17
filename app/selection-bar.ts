// The edit bar that floats over the canvas while something is selected.
// It can be dragged anywhere on the canvas by its grip, and collapsed to a small tab.
// Both are remembered. Fit track keeps the track clear of it while it is in its usual place.

const KEY = 'slotforge.selection-bar.v1';
const MARGIN = 8;

export type BarState = { x: number | null; y: number | null; collapsed: boolean };

/** Reads the saved state; anything unexpected gives the usual place, expanded. */
export function readState(raw: string | null): BarState {
  try {
    const v = JSON.parse(raw as string);
    const num = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 100000 ? n : null);
    const x = num(v?.x),
      y = num(v?.y);
    return {
      x: x === null || y === null ? null : x,
      y: x === null || y === null ? null : y,
      collapsed: v?.collapsed === true,
    };
  } catch {
    return { x: null, y: null, collapsed: false };
  }
}

/** Keeps a bar of size barW × barH inside an area of size areaW × areaH, MARGIN from the edges. */
export function clamp(
  x: number,
  y: number,
  areaW: number,
  areaH: number,
  barW: number,
  barH: number
): [number, number] {
  const maxX = Math.max(MARGIN, areaW - barW - MARGIN),
    maxY = Math.max(MARGIN, areaH - barH - MARGIN);
  return [Math.round(Math.min(maxX, Math.max(MARGIN, x))), Math.round(Math.min(maxY, Math.max(MARGIN, y)))];
}

type Options = {
  /** The canvas area the bar floats in. */
  wrap: HTMLElement;
  bar: HTMLElement;
  grip: HTMLButtonElement;
  collapse: HTMLButtonElement;
  /** The row of pills at the top of the canvas; the bar sits below it in its usual place. */
  top: HTMLElement;
  /** The zoom controls at the bottom of the canvas. */
  bottom: HTMLElement;
  say?: (message: string) => void;
};

export function setup(o: Options) {
  let state = readState(safeGet());
  // Last measured heights, for keeping room while the bar is hidden (nothing selected).
  const lastHeight = { open: 44, collapsed: 34 };

  function safeGet() {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {}
  }
  const defaultTop = () => {
    const w = o.wrap.getBoundingClientRect(),
      t = o.top.getBoundingClientRect();
    return Math.max(MARGIN, Math.round((t.height ? t.bottom - w.top : 44) + MARGIN));
  };
  function place() {
    o.bar.classList.toggle('collapsed', state.collapsed);
    o.collapse.setAttribute('aria-expanded', String(!state.collapsed));
    o.collapse.title = state.collapsed ? 'Show the edit tools' : 'Collapse the edit bar';
    o.collapse.setAttribute('aria-label', o.collapse.title);
    o.collapse.innerHTML = state.collapsed
      ? '<span class="pb-ico" aria-hidden="true">✎</span><span>Edit</span>'
      : '<span aria-hidden="true">–</span>';
    const moved = state.x !== null && state.y !== null;
    o.bar.classList.toggle('moved', moved);
    if (!moved) {
      o.bar.style.left = '';
      o.bar.style.top = defaultTop() + 'px';
      return;
    }
    const w = o.wrap.getBoundingClientRect(),
      [x, y] = clamp(state.x!, state.y!, w.width, w.height, o.bar.offsetWidth, o.bar.offsetHeight);
    o.bar.style.left = x + 'px';
    o.bar.style.top = y + 'px';
  }
  function measure() {
    const h = o.bar.offsetHeight;
    if (h) lastHeight[state.collapsed ? 'collapsed' : 'open'] = h;
  }

  // Drag by the grip.
  o.grip.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    const w = o.wrap.getBoundingClientRect(),
      b = o.bar.getBoundingClientRect(),
      dx = e.clientX - b.left,
      dy = e.clientY - b.top;
    o.grip.setPointerCapture(e.pointerId);
    o.bar.classList.add('dragging');
    const move = (ev: PointerEvent) => {
      const [x, y] = clamp(ev.clientX - w.left - dx, ev.clientY - w.top - dy, w.width, w.height, b.width, b.height);
      state = { ...state, x, y };
      place();
    };
    const end = () => {
      o.grip.removeEventListener('pointermove', move);
      o.grip.removeEventListener('pointerup', end);
      o.grip.removeEventListener('pointercancel', end);
      o.bar.classList.remove('dragging');
      save();
    };
    o.grip.addEventListener('pointermove', move);
    o.grip.addEventListener('pointerup', end);
    o.grip.addEventListener('pointercancel', end);
  });
  // Double-click the grip, or Home on it, puts the bar back in its usual place.
  const reset = () => {
    state = { ...state, x: null, y: null };
    save();
    place();
    o.say?.('Edit bar is back in its usual place.');
  };
  o.grip.addEventListener('dblclick', reset);
  o.grip.addEventListener('keydown', e => {
    const step = e.shiftKey ? 40 : 10,
      d = (
        { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<
          string,
          number[]
        >
      )[e.key];
    if (e.key === 'Home') {
      e.preventDefault();
      reset();
      return;
    }
    if (!d) return;
    e.preventDefault();
    const w = o.wrap.getBoundingClientRect(),
      b = o.bar.getBoundingClientRect(),
      [x, y] = clamp(b.left - w.left + d[0], b.top - w.top + d[1], w.width, w.height, b.width, b.height);
    state = { ...state, x, y };
    save();
    place();
  });
  o.collapse.addEventListener('click', () => {
    state = { ...state, collapsed: !state.collapsed };
    save();
    place();
    measure();
  });

  new ResizeObserver(() => {
    measure();
    place();
  }).observe(o.bar);
  new ResizeObserver(() => place()).observe(o.wrap);
  new ResizeObserver(() => place()).observe(o.top);
  place();

  return {
    /** Screen space, in px from the canvas edges, that the track should keep clear of. */
    insets() {
      const w = o.wrap.getBoundingClientRect(),
        t = o.top.getBoundingClientRect(),
        z = o.bottom.getBoundingClientRect();
      let top = t.height ? t.bottom - w.top : 0;
      if (state.x === null) {
        measure();
        top = defaultTop() + (o.bar.offsetHeight || lastHeight[state.collapsed ? 'collapsed' : 'open']);
      }
      const bottom = z.height ? w.bottom - z.top : 0;
      // Never let the overlays take most of a small canvas.
      return { top: Math.min(top, w.height * 0.35), bottom: Math.min(bottom, w.height * 0.25) };
    },
  };
}
