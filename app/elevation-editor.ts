import * as Forge from './core.ts';
import type { ElevationIssue } from './elevation.ts';

/** What the Heights & bridges panel needs from the editor (app.ts). */
export interface ElevationHost {
  get(): { pieces: SF.PlacedPiece[]; defs: SF.Definitions; selected: Set<string> };
  /** Sets the heights of the selected pieces; null resets them. */
  apply(elevation: SF.Elevation | null): void;
  focus?(issue: ElevationIssue): void;
}

function init(h: ElevationHost) {
  const F = Forge,
    H = F.Elevation,
    $ = <K extends string>(id: K) => document.getElementById(id) as SF.ById<K>;
  const section = document.createElement('section');
  section.className = 'inspector-section';
  section.innerHTML = `<details class="inspector-folder" id="height-folder"><summary><span>Heights &amp; bridges</span><span id="height-checks-badge" class="inspector-badge"></span></summary><div class="inspector-folder-body"><p id="height-selection" class="fine"></p><div id="height-fields"><div class="form-grid"><label>Start surface · mm<input id="height-start" type="number" min="-5000" max="5000" step="any"></label><label>End surface · mm<input id="height-end" type="number" min="-5000" max="5000" step="any"></label><label>Deck thickness · mm<input id="height-thickness" type="number" min="0.1" max="500" step="any"></label><label>Required clearance · mm<input id="height-clearance" type="number" min="0" max="1000" step="any"></label></div><button class="btn primary small" id="height-apply">Apply heights</button><button class="btn small" id="height-reset">Reset heights</button></div><details class="inspector-subfolder"><summary>Height guidance &amp; limitations</summary><p class="fine">Zero is the table reference level. Start and end follow the piece's drawing direction (A → B), not racing direction. Applied to every selected piece; this does not build a ramp across the group. A default 10 mm deck is an estimate for manufactured pieces—enter its actual thickness. Routed pieces default to their board thickness.</p><p class="fine">Clearance is below the upper deck. Lengths and footprints remain in plan view. Checks use sampled surfaces, not car bodies, supports or ramp bend limits. Use suitable physical ramp pieces; changing heights does not reshape a plastic piece.</p></details><p id="height-error" class="error" role="alert"></p><ul id="height-checks" class="routed-issues"></ul></div></details>`;
  document.querySelector('#selection').closest('section').after(section);
  function value(id: string) {
    const raw = ($(id) as HTMLInputElement).value.trim();
    if (!raw) throw Error('Enter all height and clearance values.');
    return Number(raw);
  }
  $('height-apply').onclick = () => {
    try {
      const e = H.settings({
        version: 1,
        startMm: value('height-start'),
        endMm: value('height-end'),
        thicknessMm: value('height-thickness'),
        clearanceMm: value('height-clearance'),
      });
      h.apply(e);
      $('height-error').textContent = '';
    } catch (e) {
      $('height-error').textContent = e.message;
    }
  };
  $('height-reset').onclick = () => {
    h.apply(null);
    $('height-error').textContent = '';
  };
  function render() {
    const { pieces, defs, selected } = h.get(),
      group = pieces.filter(p => selected.has(p.id)),
      p = group[0],
      ff = p && defs[p.definitionId].parameters.type === 'freeform';
    $('height-fields').hidden = !p || ff;
    $('height-selection').textContent = ff
      ? 'Use Edit FreeForm → Points → Height & bridge to raise individual stretches.'
      : p
        ? group.length === 1
          ? defs[p.definitionId].name
          : group.length + ' pieces selected'
        : 'Select track pieces to set their height.';
    if (p && !ff) {
      const e = H.settings(p.elevation, defs[p.definitionId].parameters.routed?.boardThicknessMm || 10);
      for (const [id, key] of [
        ['start', 'startMm'],
        ['end', 'endMm'],
        ['thickness', 'thicknessMm'],
        ['clearance', 'clearanceMm'],
      ])
        if (document.activeElement !== $('height-' + id))
          ($('height-' + id) as HTMLInputElement).value = e[key as keyof SF.Elevation] as unknown as string;
    }
    $('measurement-note').textContent = H.active(pieces, defs)
      ? 'Lengths and footprints are plan-view values. See Heights & bridges for sampled clearance checks; ramp length is not included.'
      : 'Lengths use nominal or user-entered geometry. Footprint is an approximate bounding box; overlap and clearance are not checked.';
    $('height-checks').replaceChildren();
    const issues = H.checks(pieces, defs, F);
    const badge = $('height-checks-badge');
    if (badge) {
      const warnings = issues.filter(i => i.code !== 'overpass').length;
      badge.textContent = warnings
        ? warnings + ' to check'
        : issues.length
          ? issues.length + ' clear'
          : H.active(pieces, defs)
            ? 'Set'
            : '';
      badge.classList.toggle('has-issues', warnings > 0);
    }
    for (const issue of issues.slice(0, 40)) {
      const li = document.createElement('li');
      if (h.focus && (issue.point || issue.pieceIds)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn small';
        b.textContent = issue.message;
        b.onclick = () => h.focus(issue);
        li.append(b);
      } else li.textContent = issue.message;
      if (issue.pieceIds)
        li.title = issue.pieceIds.map(id => defs[pieces.find(p => p.id === id)?.definitionId]?.name || id).join(' / ');
      $('height-checks').append(li);
    }
    if (issues.length > 40) {
      const li = document.createElement('li');
      li.textContent = issues.length - 40 + ' more checks; inspect and resolve overlaps in stages.';
      $('height-checks').append(li);
    }
    const old = $('height-labels');
    old?.remove();
    if (!H.active(pieces, defs)) return;
    const ns = 'http://www.w3.org/2000/svg',
      layer = document.createElementNS(ns, 'g');
    layer.id = 'height-labels';
    layer.setAttribute('pointer-events', 'none');
    $('roads').after(layer);
    const view = $('canvas').viewBox.baseVal,
      u = view.width / Math.max(1, $('canvas').clientWidth);
    for (const item of group) {
      if (defs[item.definitionId].parameters.type === 'freeform') continue;
      const ports = F.ports(item, defs);
      for (const [i, port] of ports.entries()) {
        const label = document.createElementNS(ns, 'text');
        label.setAttribute('x', port.position[0] as unknown as string);
        label.setAttribute('y', String(port.position[1] - 10 * u));
        label.setAttribute('font-size', String(12 * u));
        label.setAttribute('fill', 'var(--ink)');
        label.setAttribute('stroke', 'var(--panel)');
        label.setAttribute('stroke-width', String(3 * u));
        label.setAttribute('paint-order', 'stroke');
        label.textContent = (i ? 'B' : 'A') + ': ' + port.heightMm + ' mm';
        layer.append(label);
      }
    }
    for (const issue of issues.filter(i => i.point)) {
      const dot = document.createElementNS(ns, 'circle');
      // setAttribute turns the numbers into text.
      dot.setAttribute('cx', issue.point[0] as unknown as string);
      dot.setAttribute('cy', issue.point[1] as unknown as string);
      dot.setAttribute('r', String(8 * u));
      dot.setAttribute('fill', 'none');
      dot.setAttribute('stroke', issue.code === 'overpass' ? '#238447' : '#d44848');
      dot.setAttribute('stroke-width', String(2 * u));
      layer.append(dot);
    }
  }
  render();
  return { render };
}
export { init };
