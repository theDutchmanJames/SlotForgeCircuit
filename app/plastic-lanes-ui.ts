import * as Forge from './core.ts';

import type { CustomPack } from './custom-packs.ts';

const F = Forge,
  PL = F.PlasticLanes;
/** The lane spacing fields, put into `host`; onChange runs on every edit. */
function fields(host: HTMLElement, onChange: () => void) {
  const box = document.createElement('fieldset');
  box.className = 'plastic-lane-fields';
  box.innerHTML =
    '<legend>Lane spacing</legend><label class="lane-enable"><input type="checkbox"> Squeeze / Spread lanes only</label><div class="lane-options" hidden><div class="lane-field-row"><label class="field">Adjustment<select data-lane="mode"><option value="squeeze">Squeeze</option><option value="spread">Spread</option></select></label><label class="field">Spacing at the middle · mm<input data-lane="spacing" type="number" step="0.1" min="0.1" max="10000"></label></div><label class="field lane-anchor">Corner alignment<select data-lane="anchor"><option value="inner">Keep the innermost lane fixed</option><option value="centre">Move lanes around the centre</option></select></label><p class="fine lane-normal"></p><p class="fine">Smoothly changes slots and rails toward the middle, returning to normal at both ends. The road, borders and connections stay in place. Straights expand from the centre.</p></div>';
  host.append(box);
  const enabled = box.querySelector('input')!,
    mode = box.querySelector('[data-lane="mode"]') as HTMLSelectElement,
    spacing = box.querySelector('[data-lane="spacing"]') as HTMLInputElement,
    anchor = box.querySelector('[data-lane="anchor"]') as HTMLSelectElement,
    options = box.querySelector('.lane-options') as HTMLElement;
  let base: SF.PieceParameters | null = null,
    needsDefault = true;
  function display() {
    options.hidden = !enabled.checked;
    (box.querySelector('.lane-anchor') as HTMLElement).hidden = base?.type !== 'curve';
    enabled.disabled = box.hidden as boolean;
    for (const input of options.querySelectorAll('input,select') as NodeListOf<HTMLInputElement | HTMLSelectElement>)
      input.disabled = (box.hidden as boolean) || !enabled.checked;
  }
  enabled.onchange = () => {
    display();
    onChange();
  };
  mode.onchange = () => {
    try {
      if (base) {
        const normal = PL.info(base).spacingMm;
        spacing.value = String(Number((normal * (mode.value === 'spread' ? 1.15 : 0.8)).toFixed(1)));
      }
    } catch {}
    onChange();
  };
  spacing.oninput = onChange;
  anchor.onchange = onChange;
  return {
    box,
    set(z: SF.PlasticLaneAdjustment | null) {
      enabled.checked = !!z;
      mode.value = z?.mode || 'squeeze';
      spacing.value = String(z?.spacingMm ?? '');
      needsDefault = !z;
      anchor.value = z?.anchor || 'inner';
      display();
    },
    /** Reads the fields for the piece with parameters `p`; null leaves its lanes as they are. */
    read(p: SF.PieceParameters): SF.PlasticLaneAdjustment | null {
      base = p;
      box.hidden = !PL.supported(p);
      display();
      if (box.hidden) return null;
      const normal = PL.info(p).spacingMm;
      box.querySelector('.lane-normal')!.textContent =
        'Normal spacing: ' +
        Number(normal.toFixed(2)) +
        ' mm' +
        (p.laneOffsetsMm ? ' (average; individual gaps change proportionally).' : '.');
      if (needsDefault) {
        spacing.value = String(Number((normal * 0.8).toFixed(1)));
        needsDefault = false;
      }
      return enabled.checked
        ? {
            version: 1,
            mode: mode.value as SF.PlasticLaneAdjustment['mode'],
            spacingMm: Number(spacing.value),
            anchor: p.type === 'curve' ? (anchor.value as SF.PlasticLaneAdjustment['anchor']) : 'centre',
          }
        : null;
    },
  };
}
/** What the Squeeze / Spread window needs from the editor; T is the editor's note of the piece being changed. */
export interface PlasticLanesHost<T = unknown> {
  packs(): CustomPack[];
  /** Puts the variant on the track, and in pack `packId` when one is chosen. */
  apply(draft: SF.PieceDefinition, packId: string | null, token: T): Promise<void>;
}
function init<T>({ apply, packs }: PlasticLanesHost<T>) {
  const dialog = document.createElement('dialog');
  dialog.className = 'plastic-lane-dialog';
  dialog.id = 'plastic-lane-dialog';
  dialog.innerHTML =
    '<form><div class="dialog-heading"><h2>Squeeze / Spread lanes</h2><button type="button" class="btn square lane-close" aria-label="Close lane spacing">×</button></div><p class="fine">Adjust this selected piece. Other copies and the original pack stay unchanged. A modified branded piece is a custom design, not a catalogue product.</p><label class="field">Variant name<input class="lane-name" maxlength="100" required></label><div class="plastic-lane-layout"><div class="lane-form-fields"></div><div><svg class="lane-preview" aria-label="Lane spacing preview"></svg><p class="fine lane-lengths"></p></div></div><label class="lane-save"><input type="checkbox"> Also save this variant to a custom pack</label><label class="field lane-pack-field" hidden>Save to pack<select class="lane-pack"></select></label><p class="lane-error" role="alert"></p><div class="dialog-actions"><button type="button" class="btn lane-reset">Reset spacing</button><div class="spacer"></div><button type="button" class="btn lane-cancel">Cancel</button><button class="btn primary lane-apply" type="submit">Apply to selected piece</button></div></form>';
  document.body.append(dialog);
  const el = <E extends Element = HTMLElement>(s: string) => dialog.querySelector(s) as E,
    controls = fields(el('.lane-form-fields'), preview);
  let source: SF.PieceDefinition | null = null,
    draft: SF.PieceDefinition | null = null,
    token: T | null = null,
    busy = false;
  function preview() {
    if (!source) return;
    try {
      const p = { ...source.parameters };
      delete p.laneAdjustment;
      const z = controls.read(p);
      if (z) p.laneAdjustment = z;
      draft = F.validateDefinition({
        ...source,
        id: 'custom:preview',
        name: el<HTMLInputElement>('.lane-name').value,
        sku: '',
        status: 'user-defined',
        parameters: p,
      });
      const b = draft.geometry.boundsMm;
      el('.lane-preview').setAttribute('viewBox', [b[0] - 20, b[1] - 20, b[2] + 40, b[3] + 40].join(' '));
      el('.lane-preview').innerHTML = F.drawBody(draft);
      el('.lane-lengths').textContent =
        'Slot lengths: ' + draft.geometry.lanePaths.map(l => l.lengthMm.toFixed(1) + ' mm').join(' / ');
      el('.lane-error').textContent = '';
      el<HTMLButtonElement>('.lane-apply').disabled = false;
    } catch (e) {
      draft = null;
      el('.lane-error').textContent = (e as Error).message;
      el('.lane-lengths').textContent = 'Showing the original piece. Fix the spacing to preview the change.';
      el('.lane-preview').innerHTML = F.drawBody(source);
      el<HTMLButtonElement>('.lane-apply').disabled = true;
    }
  }
  el('.lane-name').oninput = preview;
  el('.lane-save input').onchange = () =>
    (el('.lane-pack-field').hidden = !el<HTMLInputElement>('.lane-save input').checked);
  el('.lane-reset').onclick = () => {
    controls.set(null);
    preview();
  };
  for (const s of ['.lane-close', '.lane-cancel'])
    el(s).onclick = () => {
      if (!busy) dialog.close();
    };
  dialog.addEventListener('cancel', e => {
    if (busy) e.preventDefault();
  });
  el('form').onsubmit = async e => {
    e.preventDefault();
    if (busy) return;
    preview();
    if (!draft) return;
    busy = true;
    const buttons = [
      ...(dialog.querySelectorAll('button,input,select') as NodeListOf<
        HTMLButtonElement | HTMLInputElement | HTMLSelectElement
      >),
    ];
    buttons.forEach(b => (b.disabled = true));
    try {
      await apply(
        draft,
        el<HTMLInputElement>('.lane-save input').checked ? el<HTMLSelectElement>('.lane-pack').value : null,
        token!
      );
      dialog.close();
    } catch (e) {
      el('.lane-error').textContent = (e as Error).message;
    } finally {
      busy = false;
      buttons.forEach(b => (b.disabled = false));
    }
  };
  return {
    /** Opens the window for definition `d`; `t` comes back to apply(). */
    open(d: SF.PieceDefinition, t: T) {
      source = d;
      token = t;
      const b = d.geometry.boundsMm;
      el('.lane-preview').setAttribute('viewBox', [b[0] - 20, b[1] - 20, b[2] + 40, b[3] + 40].join(' '));
      el<HTMLInputElement>('.lane-name').value = (
        d.parameters.laneAdjustment ? d.name : d.name + ' — lane variant'
      ).slice(0, 100);
      controls.set(
        d.parameters.laneAdjustment || {
          version: 1,
          mode: 'squeeze',
          spacingMm: Number((PL.info(d.parameters).spacingMm * 0.8).toFixed(1)),
          anchor: d.parameters.type === 'curve' ? 'inner' : 'centre',
        }
      );
      el<HTMLInputElement>('.lane-save input').checked = false;
      el('.lane-pack-field').hidden = true;
      el('.lane-pack').replaceChildren();
      for (const p of packs()) {
        const o = document.createElement('option');
        o.value = p.id;
        o.textContent = p.name;
        el('.lane-pack').append(o);
      }
      preview();
      dialog.showModal();
    },
  };
}
export { fields, init };
