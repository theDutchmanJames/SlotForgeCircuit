// Help: Routed Wood and FreeForm Drawing.
import type { Guide } from './start.ts';
export default [
  {
    id: 'routed-wood',
    title: 'Routed Wood',
    note: 'Set the slots, the conductors and the board once. Every section you add uses them.',
    words: 'mdf braid copper tape profile router lanes spacing thickness',
    related: ['routed-materials', 'table', 'freeform', 'cad'],
    tool: 'routed',
    body: `<ol class="hg-howto">
      <li>Under <b>Start from</b>, choose the profile closest to yours, such as <b>Home 1:32</b>.</li>
      <li>Open <b>Lanes</b>, <b>Slot</b>, <b>Conductors</b> and <b>Board</b> to set your own sizes. The cross-section shows each change.</li>
      <li>Under <b>Start a layout</b>, pick an empty table, an example to change, or <b>Draw it</b> in FreeForm.</li>
      <li>Add straights, corners and S-bends with <b>＋ One section</b>.</li>
      <li>Choose <b>Use in builder</b> to carry on there.</li>
    </ol>
    <h4>Pieces or one tabletop?</h4>
    <p>Under <b>Board › Routing</b>: <b>Individual pieces</b> have a wood outline of their own. With <b>Tabletop routing</b> the slots run in one continuous board.</p>
    <p class="hg-tip"><b>Tip:</b> changes apply straight away. <kbd>Ctrl</kbd> + <kbd>Z</kbd> takes one back.</p>`,
  },
  {
    id: 'routed-materials',
    title: 'Routed materials and checks',
    note: 'How much braid or tape to buy, and what to look at before you cut.',
    words: 'metres estimate radius squeeze spread lane spacing',
    related: ['routed-wood', 'cad', 'find-problems'],
    tool: 'routed',
    body: `<ul class="hg-list">
      <li><b>Total slot length</b> is how much slot there is to cut.</li>
      <li><b>Braid</b> and <b>Tape</b> count both sides of every slot, plus the extra you set under <b>Conductor allowance</b>.</li>
      <li>The checks point out tight corners, slots that fold over themselves and sections that do not fit the table.</li>
    </ul>
    <p>To bring lanes closer together or further apart in one section, select it in the builder and choose <b>Lane spacing…</b>.</p>
    <p>The checks look at the drawing from above. They say nothing about strength.</p>`,
  },
  {
    id: 'table',
    title: 'Tables and boards',
    note: 'Draw the table you have: a rectangle, an L shape, or several boards you can take apart.',
    words: 'l-shape split transport plywood designer space guide baseboard',
    related: ['measure', 'cad', 'ff-table'],
    tool: 'routed',
    body: `<p>Choose <b>Table…</b> in Routed Wood, or <b>Space guide</b> above the track in the builder.</p>
    <ul class="hg-list">
      <li><b>Rectangle</b> or <b>L shape</b>: type the sizes.</li>
      <li><b>Table Designer</b>: place several boards. Their edges snap together.</li>
      <li><b>Splits &amp; stock sheets</b>, in the Table Designer, divides the table into panels you can carry, and lays them out on as few of the sheets you buy as it can find.</li>
    </ul>
    <p class="hg-tip"><b>Tip:</b> choose <b>Lock guide</b> when the table is right, so you cannot drag it by accident.</p>`,
  },
  {
    id: 'freeform',
    title: 'FreeForm Drawing',
    note: 'Draw one slot as a smooth line. Circuit makes the other lanes beside it.',
    words: 'curve bezier spline loop oval figure eight sketch steps',
    related: ['ff-points', 'ff-exact', 'ff-lanes', 'ff-heights', 'ff-check'],
    tool: 'freeform',
    body: `<p>The steps above the table take you through it:</p>
    <ol class="hg-howto">
      <li><b>Draw the line:</b> click to place points. Keep the button down and drag to bend the line.</li>
      <li><b>Close the loop:</b> click the first point again, or choose <b>Close loop</b>.</li>
      <li><b>Lanes:</b> choose how many, and how far apart.</li>
      <li><b>Heights:</b> raise points for a bridge, or skip this.</li>
      <li><b>Check &amp; use:</b> look at the checks, then choose <b>Use in builder</b>.</li>
    </ol>
    <p>You can also start from an <b>Oval</b>, a <b>Figure eight</b>, a <b>Reference image</b> to trace, or a CAD sketch with <b>Import DXF…</b>.</p>
    <p class="hg-tip"><b>Good to know:</b> your drawing stays here while you visit other pages. To keep it, choose <b>Use in builder</b> and then <b>Save to Library</b>. <b>Discard drawing</b> throws it away.</p>`,
  },
  {
    id: 'ff-exact',
    title: 'Drawing by size, CAD import and bridges',
    note: 'Add straights and corners by their sizes, change them by number, import a DXF and raise a section over a crossing.',
    words:
      'dxf fusion cad import dimension length radius exact straight corner bridge overpass ramp slope height section',
    related: ['freeform', 'ff-points', 'ff-heights'],
    tool: 'freeform',
    body: `<ul class="hg-list">
      <li><b>Add pieces by size</b> (in the Point panel): choose where the first piece starts and which way it heads, then add straights by length and corners by radius, angle and side. Each one carries on from the end of the drawing. When the end meets the start, <b>Close loop</b> joins them exactly.</li>
      <li><b>Dimensions</b> shows the length of each straight and the radius and angle of each corner. Click one to change it. In a closed loop Circuit lengthens or shortens another straight so the loop stays closed, and says which one it changed. When nothing can take up the change, it says so.</li>
      <li><b>Import DXF…</b> reads a sketch saved as DXF. In Fusion, right-click the sketch in the browser and choose <b>Save As DXF</b>. Circuit finds the lanes that run side by side, reads their spacing, and draws the track from one of them, with straights and corners at their exact sizes. Heights in a 3D sketch come across too.</li>
      <li><b>Height…</b> raises a section between two points to a height. Circuit adds a smooth ramp on each side, long enough to stay under the steepest slope you choose. Shift-click two points first to choose them.</li>
      <li>Where the track crosses itself, the canvas shows the room under the bridge in green, or in red where it is too low.</li>
    </ul>`,
  },
  {
    id: 'ff-points',
    title: 'Shaping the line',
    note: 'Drag a point to move it, and its handles to bend the line on either side.',
    words: 'freeform anchor delete edit lock snap grid',
    related: ['freeform', 'ff-lanes'],
    tool: 'freeform',
    body: `<ul class="hg-list">
      <li><b>Draw</b> (<kbd>D</kbd>) adds points, <b>Edit</b> (<kbd>E</kbd>) moves them, and <b>Insert</b> (<kbd>I</kbd>) adds one in the middle of the line.</li>
      <li><b>Smooth</b> lets Circuit bend the line nicely through the point. <b>Straight</b> straightens the stretch to the next point.</li>
      <li><b>Smooth joins…</b> evens out several points at once. Select them with <kbd>Shift</kbd> + click.</li>
      <li><b>Lock</b> keeps a point where it is.</li>
      <li><b>Snap 10 mm</b> places points on a grid.</li>
    </ul>
    <p>Choose <b>All settings</b> to type exact positions.</p>
    <p class="hg-tip"><b>Tip:</b> fewer points give smoother curves.</p>`,
  },
  {
    id: 'ff-lanes',
    title: 'FreeForm lanes',
    note: 'Set how many lanes you want and on which side of your line they go.',
    words: 'count numbering distance',
    related: ['freeform', 'ff-points', 'ff-check'],
    tool: 'freeform',
    body: `<ul class="hg-list">
      <li>Set the number of lanes and the normal spacing between them.</li>
      <li>The line you drew stays where it is. The others go to its left or right; the arrow on the line shows the drawing direction.</li>
      <li><b>Squeeze</b> or <b>Spread</b> brings the lanes closer together or further apart. Select the point where the stretch starts and set the spacing halfway. It is back to normal at the next point.</li>
      <li><b>Stretch…</b> does the same over several curves.</li>
    </ul>`,
  },
  {
    id: 'ff-table',
    title: 'FreeForm table and routing',
    note: 'The size of your table, and of the slots and conductors you will cut.',
    words: 'board slot width depth braid construction l shape',
    related: ['table', 'routed-wood', 'ff-check'],
    tool: 'freeform',
    body: `<ul class="hg-list">
      <li>Set the table's length and width, and whether it is a rectangle, an L shape or several boards.</li>
      <li><b>Routing dimensions</b> holds the slot, the conductors, the board and the distance to the table's edge.</li>
      <li><b>Bridge clearance</b> sets how thick a bridge is and how much room cars need under it.</li>
    </ul>
    <p>Choose the <b>Apply</b> button after changing the numbers.</p>`,
  },
  {
    id: 'ff-heights',
    title: 'FreeForm heights',
    note: 'Give points a height to make a bridge. The road climbs from one point to the next.',
    words: 'ramp elevation crossing figure eight over',
    related: ['heights', 'ff-table', 'freeform'],
    tool: 'freeform',
    body: `<ol class="hg-howto">
      <li>Go to the <b>Heights</b> step and select a point near the crossing.</li>
      <li>Set its height. Do the same for the points on either side of the bridge.</li>
      <li>A green mark at the crossing means there is enough room underneath.</li>
    </ol>
    <p>Without heights, the slots would run through each other at a crossing, and the checks say so.</p>`,
  },
  {
    id: 'ff-check',
    title: 'Checking a drawing',
    note: 'See what still needs attention and the length of each lane, then take it to the builder.',
    words: 'freeform tight radius fold',
    related: ['freeform', 'ff-points', 'saving'],
    tool: 'freeform',
    body: `<ul class="hg-list">
      <li>Click a check to go to the place it is about.</li>
      <li>A bend that is too tight can make the inner lanes fold over. Move the points apart, or bring the lanes closer together.</li>
      <li><b>Tools › Curvature colours</b> shows where the tight bends are.</li>
      <li><b>Use in builder</b> puts the drawing in Track Builder. To change it later, choose <b>Edit FreeForm…</b> there.</li>
    </ul>`,
  },
] as Guide[];
