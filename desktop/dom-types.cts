'use strict';
// Writes app/dom-ids.d.ts: every id in app/index.html with the type of its element, so the type check
// knows `$('power-metres')` is an <input> and `$('help-dialog')` a <dialog>.
//   node desktop/dom-types.cts           rewrite the file
//   node desktop/dom-types.cts --check   fail if the file is out of date (part of `npm run typecheck`)
const fs: typeof import('node:fs') = require('node:fs');
const path: typeof import('node:path') = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'app', 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const target = path.join(root, 'app', 'dom-ids.d.ts');

const ids = new Map<string, string>();
for (const m of html.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
  const id = /\sid\s*=\s*"([^"]+)"/.exec(m[2])?.[1];
  if (!id) continue;
  if (ids.has(id)) throw Error(`app/index.html uses the id "${id}" twice.`);
  ids.set(id, m[1].toLowerCase());
}
// Named controls of each <form id="…">, so `$('piece-form').elements.lengthMm` is known to be an <input>.
// A name used by several controls (radio buttons) is a RadioNodeList, as in the browser.
const forms = new Map<string, Map<string, string>>();
for (const m of html.matchAll(/<form\b[^>]*\sid\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)) {
  const named = new Map<string, string>();
  for (const c of m[2].matchAll(/<(input|select|textarea|button|output|fieldset)\b([^>]*)>/g)) {
    const name = /\sname\s*=\s*"([^"]+)"/.exec(c[2])?.[1];
    if (name) named.set(name, named.has(name) ? 'RadioNodeList' : `SF.Tag<'${c[1]}'>`);
  }
  forms.set(m[1], named);
}
const byName = ([a]: [string, ...unknown[]], [b]: [string, ...unknown[]]) => (a < b ? -1 : a > b ? 1 : 0);
const key = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : `'${k}'`);
const lines = [...ids]
  .sort(byName)
  .map(([id, tag]) => (forms.has(id) ? `    '${id}': SF.FormWith<Forms['${id}']>;` : `    '${id}': SF.Tag<'${tag}'>;`));
const formLines = [...forms]
  .sort(byName)
  .flatMap(([id, named]) => [
    `    '${id}': {`,
    ...[...named].sort(byName).map(([name, type]) => `      ${key(name)}: ${type};`),
    '    };',
  ]);
const text = `// Generated from app/index.html by desktop/dom-types.cts; do not edit. Run \`node desktop/dom-types.cts\`.
// Every element id in the page with the type of its element, used by the \`$(id)\` helpers, and the
// named controls of each form.

declare namespace SF {
  type Tag<T extends string> = T extends keyof HTMLElementTagNameMap
    ? HTMLElementTagNameMap[T]
    : T extends keyof SVGElementTagNameMap
      ? SVGElementTagNameMap[T]
      : HTMLElement;

  type FormWith<C> = HTMLFormElement & { elements: HTMLFormControlsCollection & C };

  interface Forms {
${formLines.join('\n')}
  }

  interface Ids {
${lines.join('\n')}
  }

  /** The element for an id in index.html, or HTMLElement for ids made by script. */
  type ById<K extends string> = K extends keyof Ids ? Ids[K] : HTMLElement;
}
`;

if (process.argv.includes('--check')) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : '';
  if (current !== text) {
    console.error('app/dom-ids.d.ts is out of date with app/index.html. Run: node desktop/dom-types.cts');
    process.exit(1);
  }
} else {
  fs.writeFileSync(target, text);
  console.log(`Wrote app/dom-ids.d.ts with ${ids.size} ids.`);
}
