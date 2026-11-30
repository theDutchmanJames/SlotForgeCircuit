// @ts-check
(function (root) {
  'use strict';
  const F = root.Forge,
    PL = F.PlasticLanes;
  function fields(host, onChange) {
    const box = document.createElement('fieldset');
    box.className = 'plastic-lane-fields';
    box.innerHTML =
      '<legend>Lane spacing</legend><label class="lane-enable"><input type="checkbox"> Squeeze / Spread lanes only</label><div class="lane-options" hidden><div class="lane-field-row"><label class="field">Adjustment<select data-lane="mode"><option value="squeeze">Squeeze</option><option value="spread">Spread</option></select></label><label class="field">Spacing at the middle · mm<input data-lane="spacing" type="number" step="0.1" min="0.1" max="10000"></label></div><label class="field lane-anchor">Corner alignment<select data-lane="anchor"><option value="inner">Keep the innermost lane fixed</option><option value="centre">Move lanes around the centre</option></select></label><p class="fine lane-normal"></p><p class="fine">Smoothly changes slots and rails toward the middle, returning to normal at both ends. The road, borders and connections stay in place. Straights expand from the centre.</p></div>';
    host.append(box);
    const enabled = box.querySelector('input'),
      mode = /** @type {HTMLSelectElement} */ (box.querySelector('[data-lane="mode"]')),
      spacing = /** @type {HTMLInputElement} */ (box.querySelector('[data-lane="spacing"]')),
      anchor = /** @type {HTMLSelectElement} */ (box.querySelector('[data-lane="anchor"]')),
      options = /** @type {HTMLElement} */ (box.querySelector('.lane-options'));
    let base = null,
      needsDefault = true;
    function display() {
      options.hidden = !enabled.checked;
      /** @type {HTMLElement} */ (box.querySelector('.lane-anchor')).hidden = base?.type !== 'curve';
      enabled.disabled = /** @type {boolean} */ (box.hidden);
      for (const input of /** @type {NodeListOf<HTMLInputElement | HTMLSelectElement>} */ (
        options.querySelectorAll('input,select')
      ))
        input.disabled = /** @type {boolean} */ (box.hidden) || !enabled.checked;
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
      set(z) {
        enabled.checked = !!z;
        mode.value = z?.mode || 'squeeze';
        spacing.value = String(z?.spacingMm ?? '');
        needsDefault = !z;
        anchor.value = z?.anchor || 'inner';
        display();
      },
      read(p) {
        base = p;
        box.hidden = !PL.supported(p);
        display();
        if (box.hidden) return null;
        const normal = PL.info(p).spacingMm;
        box.querySelector('.lane-normal').textContent =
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
              mode: mode.value,
              spacingMm: Number(spacing.value),
              anchor: p.type === 'curve' ? anchor.value : 'centre',
            }
          : null;
      },
    };
  }
  function init({ apply, packs }) {
    const dialog = document.createElement('dialog');
    dialog.className = 'plastic-lane-dialog';
    dialog.id = 'plastic-lane-dialog';
    dialog.innerHTML =
      '<form><div class="dialog-heading"><h2>Squeeze / Spread lanes</h2><button type="button" class="btn square lane-close" aria-label="Close lane spacing">×</button></div><p class="fine">Adjust this selected piece. Other copies and the original pack stay unchanged. A modified branded piece is a custom design, not a catalogue product.</p><label class="field">Variant name<input class="lane-name" maxlength="100" required></label><div class="plastic-lane-layout"><div class="lane-form-fields"></div><div><svg class="lane-preview" aria-label="Lane spacing preview"></svg><p class="fine lane-lengths"></p></div></div><label class="lane-save"><input type="checkbox"> Also save this variant to a custom pack</label><label class="field lane-pack-field" hidden>Save to pack<select class="lane-pack"></select></label><p class="lane-error" role="alert"></p><div class="dialog-actions"><button type="button" class="btn lane-reset">Reset spacing</button><div class="spacer"></div><button type="button" class="btn lane-cancel">Cancel</button><button class="btn primary lane-apply" type="submit">Apply to selected piece</button></div></form>';
    document.body.append(dialog);
    const el = s => dialog.querySelector(s),
      controls = fields(el('.lane-form-fields'), preview);
    let source = null,
      draft = null,
      token = null,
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
          name: el('.lane-name').value,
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
        el('.lane-apply').disabled = false;
      } catch (e) {
        draft = null;
        el('.lane-error').textContent = e.message;
        el('.lane-lengths').textContent = 'Showing the original piece. Fix the spacing to preview the change.';
        el('.lane-preview').innerHTML = F.drawBody(source);
        el('.lane-apply').disabled = true;
      }
    }
    el('.lane-name').oninput = preview;
    el('.lane-save input').onchange = () => (el('.lane-pack-field').hidden = !el('.lane-save input').checked);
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
        .../** @type {NodeListOf<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>} */ (
          dialog.querySelectorAll('button,input,select')
        ),
      ];
      buttons.forEach(b => (b.disabled = true));
      try {
        await apply(draft, el('.lane-save input').checked ? el('.lane-pack').value : null, token);
        dialog.close();
      } catch (e) {
        el('.lane-error').textContent = e.message;
      } finally {
        busy = false;
        buttons.forEach(b => (b.disabled = false));
      }
    };
    return {
      open(d, t) {
        source = d;
        token = t;
        const b = d.geometry.boundsMm;
        el('.lane-preview').setAttribute('viewBox', [b[0] - 20, b[1] - 20, b[2] + 40, b[3] + 40].join(' '));
        el('.lane-name').value = (d.parameters.laneAdjustment ? d.name : d.name + ' — lane variant').slice(0, 100);
        controls.set(
          d.parameters.laneAdjustment || {
            version: 1,
            mode: 'squeeze',
            spacingMm: Number((PL.info(d.parameters).spacingMm * 0.8).toFixed(1)),
            anchor: d.parameters.type === 'curve' ? 'inner' : 'centre',
          }
        );
        el('.lane-save input').checked = false;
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
  root.PlasticLanesUI = { fields, init };
})(typeof globalThis !== 'undefined' ? globalThis : this);
