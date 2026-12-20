// Help: getting started, and what is the same everywhere in Circuit.
/** One guide: what Help lists, searches and shows. */
export interface Guide {
  id: string;
  title: string;
  /** The "In plain words" line (plain text). */
  note: string;
  /** Extra words to find it by. */
  words: string;
  /** The guides it leads to. */
  related: string[];
  /** The page, or page/panel, that "Show me" opens. */
  tool?: string;
  /** HTML. */
  body: string;
}
export default [
  {
    id: 'first-track',
    title: 'Your first track',
    note: 'Pick your brand, click pieces until the loop closes, check it, and save it.',
    words: 'start begin tutorial guide quick how new beginner steps template',
    related: ['piece-list', 'close-loop', 'find-problems', 'saving'],
    tool: 'builder',
    body: `<ol class="hg-howto">
      <li>In <b>Track Builder</b>, click the pack name at the top left and choose your brand, such as Carrera or Scalextric.</li>
      <li>Click a piece in the list to place it. The next one joins the free end of the selected piece.</li>
      <li>Carry on until the last piece meets the first. The label above the track then says <b>Closed circuit</b>.</li>
      <li>Look at the <b>Track sheet</b> on the right: the lap length of each lane, the heights and the checks.</li>
      <li>Press <b>▶ Live preview</b> under the track to watch a car drive each lane.</li>
      <li>Type a name at the top left and choose <b>Save to Library</b>.</li>
    </ol>
    <p class="hg-tip"><b>Tip:</b> for a head start, choose <b>File › Start from a template…</b>: ready-made circuits for your track system, which you can change.</p>`,
  },
  {
    id: 'pages',
    title: 'Finding your way',
    note: 'Three pages to design on and three for your files, all in the bar at the top.',
    words: 'navigation menu header pages where layout workspace overview',
    related: ['first-track', 'track-builder', 'shortcuts'],
    body: `<h4>Design</h4>
    <ul class="hg-list">
      <li><b>Track Builder</b>: snap pieces together, plastic or routed.</li>
      <li><b>Routed Wood</b>: set up the slots, braid or tape and board for a wooden track.</li>
      <li><b>FreeForm Drawing</b>: draw one slot as a smooth line and let Circuit make the other lanes.</li>
    </ul>
    <h4>Files</h4>
    <ul class="hg-list">
      <li><b>Track Library</b>: every track you saved.</li>
      <li><b>Track Packs</b>: the pieces of each brand, your own pieces, and how many you own.</li>
      <li><b>Import &amp; Export</b>: PDF, pictures, parts lists, CAD drawings and backups.</li>
    </ul>
    <p><b>Settings</b>, at the top right, holds the theme, the units, the shortcuts and updates.</p>
    <p class="hg-tip"><b>Tip:</b> press <kbd>F1</kbd> on any page for help about that page. Leave Help open and it follows you around.</p>`,
  },
  {
    id: 'tabs',
    title: 'Several tracks in tabs',
    note: 'Keep several tracks open at once, and copy pieces from one to another.',
    words: 'tab multiple open switch copy paste project compare',
    related: ['saving', 'library', 'edit-pieces'],
    tool: 'builder',
    body: `<p>The tabs are above the track in Track Builder. Each tab has its own track, undo steps and view.</p>
    <ul class="hg-list">
      <li><b>＋</b> opens an empty tab (<kbd>Ctrl</kbd> + <kbd>T</kbd>).</li>
      <li><b>⧉</b> copies the track in front into a new tab, to try a change without losing the first version.</li>
      <li>To open a saved track beside the others, choose <b>⋯ › Open in a new tab</b> on its card in the Track Library. For a file, choose <b>File › Open track file in a new tab…</b>.</li>
      <li>Copy pieces in one tab and paste them in another with <kbd>Ctrl</kbd> + <kbd>C</kbd> and <kbd>Ctrl</kbd> + <kbd>V</kbd>.</li>
    </ul>
    <p class="hg-tip"><b>Good to know:</b> open tabs come back after a restart, but a workspace backup holds only the tab in front. Save the others to the Track Library.</p>`,
  },
  {
    id: 'saving',
    title: 'Saving your work',
    note: 'Circuit keeps the open track as you work. Save to Library keeps a named copy you can return to.',
    words: 'save autosave library file lost keep storage disk browser undo history',
    related: ['library', 'backup', 'export'],
    tool: 'builder',
    body: `<ul class="hg-list">
      <li><b>As you work:</b> the open track is saved by itself. The mark beside its name says where, such as <b>Saved to disk</b>.</li>
      <li><b>Save to Library:</b> keeps the track in your Track Library. If it is already there, you choose between updating it and saving a new track.</li>
      <li><b>File › Export track file</b> (<kbd>Ctrl</kbd> + <kbd>S</kbd>): saves a file you can share or move to another computer.</li>
    </ul>
    <p>Changed your mind? Use <b>↶</b> and <b>↷</b>, or <b>▾</b> beside them to go back several steps at once.</p>`,
  },
  {
    id: 'shortcuts',
    title: 'Keyboard and mouse',
    note: 'Press ? for the whole list. You can change the Track Builder keys in Settings.',
    words: 'keys hotkeys keybinds shortcut pan zoom wheel change customise',
    related: ['edit-pieces', 'settings'],
    tool: 'settings',
    body: `<h4>Moving around the track</h4>
    <ul class="hg-list">
      <li>Turn the <b>mouse wheel</b> to zoom. Hold <kbd>Space</kbd> and drag to move the view.</li>
      <li><kbd>Shift</kbd> + <kbd>F</kbd> fits the whole track. <kbd>F</kbd> zooms to what is selected.</li>
      <li><kbd>H</kbd> hides both sidebars, and brings them back.</li>
    </ul>
    <h4>Help</h4>
    <ul class="hg-list">
      <li><kbd>F1</kbd> opens help for the page you are on, and closes it again.</li>
      <li><kbd>?</kbd> shows every shortcut.</li>
    </ul>
    <p>To use other keys, go to <b>Settings › Shortcuts › Change shortcuts…</b>. These guides name the standard ones.</p>`,
  },
] as Guide[];
