// Help: Track Library, Import & Export and Settings.
import type { Guide } from './start.ts';
export default [
  {
    id: 'library',
    title: 'Track Library',
    note: 'Every track you saved, as a picture you can open, copy or export.',
    words: 'saved open rename duplicate delete restore search bench favourite',
    related: ['saving', 'tabs', 'backup'],
    tool: 'library',
    body: `<ul class="hg-list">
      <li>The large card at the top is the track open in the builder. <b>Save changes</b> updates it in the library, and <b>Save as…</b> makes a new one.</li>
      <li><b>Open</b> on a card opens that track in the builder. <kbd>Ctrl</kbd> + click opens it in a new tab.</li>
      <li><b>⋯</b> has rename, duplicate, export and more. The star marks your favourites.</li>
      <li>Find a track by name, or sort by date, name, lap length or size.</li>
    </ul>
    <p>A deleted track goes to the <b>Bin</b>, which keeps the last 20. <b>Restore</b> puts it back.</p>`,
  },
  {
    id: 'export',
    title: 'Import & Export',
    note: 'Choose what on the left, the kind of file at the top, and save.',
    words: 'pdf png csv file share print json open send',
    related: ['cad', 'backup', 'library'],
    tool: 'export',
    body: `<ul class="hg-list">
      <li><b>Track file:</b> the complete track, to open again or send to someone with Circuit.</li>
      <li><b>PDF report:</b> the drawing, lane lengths and parts list on A4, ready to print.</li>
      <li><b>Picture:</b> a PNG for a forum or a message.</li>
      <li><b>Parts list:</b> every piece with its code and quantity, for a spreadsheet.</li>
      <li><b>Drawing:</b> SVG or DXF of routed track, for CAD.</li>
      <li><b>3D files:</b> a routed board or bridge supports as STL.</li>
    </ul>
    <h4>Bringing something in</h4>
    <p>Drop a file on <b>Drop a file here</b>, or choose <b>Import a file…</b>. It can be a track, a track pack or a workspace backup. You see what is in it before anything changes.</p>`,
  },
  {
    id: 'cad',
    title: 'Drawings for CAD and cutting',
    note: 'Full-size SVG or DXF of your routed track, with the slots, braid lines and table on their own layers.',
    words: 'cnc laser router template panels cutter kerf offset toolpath compensation outline merge',
    related: ['routed-wood', 'table', 'export'],
    tool: 'export',
    body: `<ol class="hg-howto">
      <li>Choose the track on the left, then <b>Drawing</b> at the top.</li>
      <li>Choose <b>Choose layers and save…</b> and tick what you need, such as slot centres, slot edges or the table.</li>
      <li>Save it as SVG or DXF.</li>
      <li>In your CAD program, measure the <b>100 mm scale line</b> to make sure nothing was resized.</li>
    </ol>
    <h4>Ready for a router</h4>
    <ul class="hg-list">
      <li><b>One merged outline</b> draws a single line round all the pieces that touch, instead of one per piece.</li>
      <li><b>Cut lines for my cutters</b> asks for the width of your cutters and draws where their centre runs: round the outside, through the slots and through the braid recesses. Each has its own layer.</li>
    </ul>
    <p>With cut lines, turn off the cutter compensation in your CAM program, or it is counted twice. The other layers are the real edges, without compensation. The drawing holds only routed sections, not plastic pieces.</p>`,
  },
  {
    id: 'solids',
    title: '3D files and bridge supports',
    note: 'STL files for your 3D printer or router: supports that hold up a bridge, or the routed board with its slots.',
    words: '3d print printer stl support pillar bridge stand board model slicer',
    related: ['heights', 'cad', 'export'],
    tool: 'export',
    body: `<h4>Bridge supports</h4>
    <ol class="hg-howto">
      <li>Give the raised pieces their heights in Track Builder, and set the deck thickness of your track.</li>
      <li>In <b>Import &amp; Export</b>, choose the track and then <b>3D files</b>, <b>Bridge supports</b>.</li>
      <li>Choose how long a support is and how far apart they may be.</li>
      <li><b>Save 3D files</b> gives a ZIP with a file for each different support, how many to print of each, and a map with their places.</li>
    </ol>
    <p>Each support has the height of the track at its place and a top that follows the slope. It stands at a joint, holds both pieces, and moves aside when other track passes underneath. Where there is no room at all, it says so.</p>
    <h4>Routed board</h4>
    <p>One solid with the slots and braid recesses cut to the depths of your profile. A table made of boards gives a file for each panel. The track has to be flat.</p>
    <p class="hg-tip"><b>Tip:</b> print one support first and try it under your track.</p>`,
  },
  {
    id: 'backup',
    title: 'Backups',
    note: 'One file with your library, your packs and the open track. Make one now and then.',
    words: 'restore workspace move computer safe lost data folder storage transfer',
    related: ['saving', 'library', 'settings'],
    tool: 'settings',
    body: `<ol class="hg-howto">
      <li>Go to <b>Settings › Your saved work</b> and choose <b>Save backup…</b>.</li>
      <li>Keep the file somewhere else, such as a USB stick.</li>
      <li>To put it back, or to move to another computer, choose <b>Import a file…</b> in Import &amp; Export.</li>
    </ol>
    <p>With several tabs open, only the track in front is in the backup. Save the others to the Track Library first.</p>`,
  },
  {
    id: 'settings',
    title: 'Settings',
    note: 'The look, the units, the keys and where your work is kept.',
    words: 'theme dark light colours metric imperial inches updates preferences welcome rotate step',
    related: ['shortcuts', 'backup'],
    tool: 'settings',
    body: `<ul class="hg-list">
      <li><b>Look:</b> pick a theme, or make one with <b>Your own colours</b>.</li>
      <li><b>Units:</b> metric or imperial. Pieces stay defined in millimetres.</li>
      <li><b>Your saved work:</b> where it is on this computer, and <b>Save backup…</b>.</li>
      <li><b>Updates:</b> in the desktop app, looks for a newer version.</li>
      <li><b>Building:</b> how far Rotate turns a piece, the FreeForm grid and the welcome window.</li>
      <li><b>Shortcuts:</b> change the keys of the Track Builder.</li>
    </ul>
    <p>Everything here is saved as you change it.</p>`,
  },
] as Guide[];
