// Help: the Track Builder and the panels at its right.
import type { Guide } from './start.ts';
export default [
  {
    id: 'track-builder',
    title: 'Track Builder',
    note: 'Pieces on the left, your track in the middle, and facts and settings on the right.',
    words: 'builder canvas editor layout inspector sheet overview workspace',
    related: ['piece-list', 'edit-pieces', 'find-problems', 'preview'],
    tool: 'builder',
    body: `<ul class="hg-list">
      <li><b>Left:</b> the pack you build with and its pieces. Click one to add it.</li>
      <li><b>Middle:</b> the track. Click a piece to select it; drag it to move it. An edit bar appears with Rotate, Mirror, Duplicate and Delete.</li>
      <li><b>Right:</b> the <b>Track sheet</b>, with the lap per lane, the heights and the checks. The icons beside it open the other panels: the selected piece, heights, timing, power, lengths, parts and the preview car.</li>
      <li><b>Top:</b> <b>Snap</b>, <b>Tools</b> for checking and measuring, undo, <b>Save to Library</b> and <b>File</b>.</li>
    </ul>
    <p>Right-click a piece for what you can do with it.</p>
    <p class="hg-tip"><b>Tip:</b> with Help open, click one of the icons on the right: the guide changes to that panel.</p>`,
  },
  {
    id: 'piece-list',
    title: 'Adding pieces',
    note: 'Click a piece to join it to the selected end, or drag a placed piece to where you want it.',
    words:
      'place catalogue list search favourites recent star folders snap parallel 4 lanes four brand pack filter mirror',
    related: ['close-loop', 'edit-pieces', 'packs', 'you-own'],
    tool: 'builder',
    body: `<ol class="hg-howto">
      <li>Click the pack name to choose another brand.</li>
      <li>Find the piece: use the folders (<b>Straights</b>, <b>Corners</b> and so on), or type a name or part number.</li>
      <li>Click it. It joins the free end of the selected piece.</li>
    </ol>
    <h4>Handy</h4>
    <ul class="hg-list">
      <li><b>Favourites:</b> the star on a piece keeps it at the top of the list. The pieces you used lately are there too.</li>
      <li><b>Two tracks side by side:</b> drag a piece beside another and it snaps alongside. For curves, use the next radius up on the outside.</li>
      <li><b>No snapping for a moment:</b> hold <kbd>Shift</kbd> while you drag.</li>
      <li>The <b>filter button</b> beside the search can show all folders in one list, search every pack, or mirror new pieces.</li>
    </ul>
    <details class="hg-more"><summary>Why can't I place some pieces?</summary><p>For some pieces only a picture is known, not the measurements. In <b>Track Packs</b>, use <b>Copy &amp; adjust</b> to make your own version and fill in what you measure.</p></details>`,
  },
  {
    id: 'close-loop',
    title: 'Closing the loop',
    note: 'When every end is joined you get lap lengths and Live preview. Circuit can look for pieces that fill a gap.',
    words: 'gap assistant circuit open ends join connect fit slack play tolerance imperfect joint nearly',
    related: ['find-problems', 'lengths', 'preview'],
    tool: 'builder',
    body: `<p>The label above the track tells you whether the circuit is closed.</p>
    <ol class="hg-howto">
      <li>Choose <b>Tools › Gap assistant…</b>.</li>
      <li>Choose the two open ends to connect, then <b>Search up to 8 pieces</b>.</li>
      <li>Click a result to see it, then <b>Add this connection</b>.</li>
    </ol>
    <p>The shortest ways come first. One that would lie on top of your track says <b>overlaps the track</b> and comes last.</p>
    <h4>It fits on the table, but not on paper</h4>
    <p>Real joints have some play, so a track can go together although the drawing leaves a gap. When two ends nearly meet (up to 60 mm and 12°), the <b>Track sheet</b> says how far apart they are. Choose <b>Treat as closed</b>, and you get lap lengths and Live preview. It also shows how much each joint in the loop has to give. <b>Open it again</b> undoes it.</p>
    <p>Circuit never stretches a plastic piece to make it fit. If nothing is found, change a straight or a curve near the gap and try again. Both ends must be at the same height.</p>
    <p class="hg-tip"><b>Tip:</b> on routed track, <b>Routed tools</b> in the piece list has <b>Fill closing gap…</b> and <b>Reshape to close…</b>, which bend a section to fit.</p>`,
  },
  {
    id: 'edit-pieces',
    title: 'Changing pieces',
    note: 'Select one piece or many, then move, turn, mirror, copy, group or lock them.',
    words:
      'select selection selected rotate duplicate delete replace ramp nudge arrow position layer order borders edit bar',
    related: ['shortcuts', 'heights', 'tabs', 'own-pieces'],
    tool: 'builder/selection',
    body: `<h4>Selecting</h4>
    <ul class="hg-list">
      <li>Click a piece. <kbd>Shift</kbd> + click adds or removes one.</li>
      <li>Drag over empty space to select an area; its size shows as you drag.</li>
    </ul>
    <h4>Changing</h4>
    <ul class="hg-list">
      <li><kbd>R</kbd> rotates, <kbd>M</kbd> mirrors, <kbd>Delete</kbd> removes. <kbd>Ctrl</kbd> + <kbd>D</kbd> duplicates.</li>
      <li>The arrow keys move the selection 1 mm, or 10 mm with <kbd>Shift</kbd>.</li>
      <li>The <b>edit bar</b> can be dragged by its ⠿ grip, or made small with <b>–</b>.</li>
    </ul>
    <h4>In the Selected piece panel</h4>
    <ul class="hg-list">
      <li><b>Add borders…</b> puts matching borders along the road.</li>
      <li><b>Group</b> keeps pieces together; <b>Lock</b> stops them being moved by accident.</li>
      <li><b>Replace piece…</b> swaps it for another that fits, with a preview first.</li>
      <li><b>Position &amp; rotation</b> takes exact numbers.</li>
    </ul>`,
  },
  {
    id: 'measure',
    title: 'Measuring and tracing',
    note: 'Measure between two points or two pieces, or put a picture of an old plan behind the track.',
    words: 'distance angle dimension ruler reference image photo trace background space guide room table size',
    related: ['lengths', 'table', 'export'],
    tool: 'builder',
    body: `<ul class="hg-list">
      <li><b>Between two points:</b> choose <b>Tools › Measure distance / angle</b>, then click twice.</li>
      <li><b>Between two pieces:</b> press <kbd>Shift</kbd> + <kbd>P</kbd> and click both. It measures between the centres of their closest ends.</li>
      <li><b>Saved measurements…</b> in the same menu lets you name them, delete them or put them in the PDF. <kbd>Shift</kbd> + <kbd>Backspace</kbd> deletes the last one.</li>
      <li><b>Space guide</b>, above the track, draws your table or floor space. Drag it by its edge.</li>
      <li><b>Tools › Reference image…</b> puts a picture behind the track. Click two points on it and type the real distance, and it is to scale.</li>
    </ul>
    <p class="hg-tip"><b>Good to know:</b> a measurement stays where you put it. It does not move along with the pieces.</p>`,
  },
  {
    id: 'fit-space',
    title: 'Fitting your room or table',
    note: 'Set the space you have, and Circuit looks for the place and angle where the whole track fits.',
    words: 'room table space guide fit place rotate turn position l-shape attic smallest size',
    related: ['measure', 'table', 'lengths'],
    tool: 'builder',
    body: `<ol class="hg-howto">
      <li>Choose <b>Space guide</b> above the track and enter your room or table: a rectangle, an L shape or several boards.</li>
      <li>Choose <b>Tools › Fit track in my space…</b>.</li>
      <li>You see the track in its new place and how much room is left all round. Choose <b>Apply: move the track</b>.</li>
    </ol>
    <p>Straight turns come first. Only when none of those fits does it try other angles, down to a quarter of a degree. In an L-shaped room the track can go round the missing corner.</p>
    <p>If it does not fit, it says how far the track sticks out now. Take out a straight, or make the space larger.</p>
    <p class="hg-tip"><b>Good to know:</b> your saved measurements move along with the track. A reference image stays where it is.</p>`,
  },
  {
    id: 'find-problems',
    title: 'Finding problems',
    note: 'Circuit lists what to look at. Click a line and it shows you the place on the track.',
    words: 'check warning error overlap crossing on top car envelope curvature colours ring circle',
    related: ['close-loop', 'heights', 'power'],
    tool: 'builder',
    body: `<ol class="hg-howto">
      <li>Choose <b>Find problems</b> on the Track sheet, or in <b>Tools</b>.</li>
      <li>Click a line. A ring marks the place on the track.</li>
      <li>Fix it, or press <kbd>Esc</kbd> to clear the ring.</li>
    </ol>
    <p>Pieces that lie on top of each other are listed too, with how much they overlap. Move one, or give the pieces heights to make a bridge.</p>
    <ul class="hg-list">
      <li><b>On top of each other:</b> the part two pieces share is red on the track, also while you drag.</li>
      <li><b>Outside your space:</b> with a space guide or table, you see how far pieces stick out.</li>
      <li><b>Cars that would touch:</b> uses the car size under Preview car. If it says the car is wider than the lanes, set the scale of your cars there.</li>
    </ul>
    <p>Two more checks are in <b>Tools</b>:</p>
    <ul class="hg-list">
      <li><b>Car clearance envelope…</b> shows the room a car takes up on every lane. Where two cars would touch it turns red, and the list says by how much. It also says how far a car sticks out over your table.</li>
      <li><b>Curvature colours</b> colours the slots by how tight they are, from red (under 150 mm radius) to blue.</li>
    </ul>
    <p>These are planning checks. Try the real pieces before you build something permanent.</p>`,
  },
  {
    id: 'heights',
    title: 'Heights and bridges',
    note: 'Give a piece a start and an end height to make ramps and bridges, and see if cars fit underneath.',
    words: 'ramp elevation slope flyover crossing over under level',
    related: ['find-problems', 'edit-pieces', 'solids', 'ff-heights'],
    tool: 'builder/heights',
    body: `<ol class="hg-howto">
      <li>Select a piece. Its two ends are marked A and B.</li>
      <li>Set <b>Start surface</b> (A) and <b>End surface</b> (B). Zero is the table. Use the same number twice for a level bridge.</li>
      <li>Choose <b>Apply heights</b>.</li>
    </ol>
    <p>For a ramp over several pieces, select them and choose <b>Tools › Ramp across selection…</b>: Circuit spreads the climb over them.</p>
    <ul class="hg-list">
      <li><b>Required clearance</b> is the room your cars need under the bridge. It starts at 50 mm.</li>
      <li><b>Deck thickness</b> is how thick the upper road is. Measure yours.</li>
    </ul>
    <p>Two ends only join when they are at the same height. Lengths are measured flat, seen from above.</p>`,
  },
  {
    id: 'timing',
    title: 'Timing line and direction',
    note: 'Mark where laps start and which way you race.',
    words: 'start finish lap forward reverse lane names slotforge timing',
    related: ['preview', 'export', 'lengths'],
    tool: 'builder/timing',
    body: `<ol class="hg-howto">
      <li>Select the road piece with your start/finish line.</li>
      <li>Choose <b>Set on selected road</b>.</li>
      <li>Set how far along the piece the line is, and the <b>Travel direction</b>.</li>
      <li>Give the lanes a name if you like.</li>
    </ol>
    <p>This goes along in the track file, for SlotForge Timing.</p>`,
  },
  {
    id: 'power',
    title: 'Power taps',
    note: 'Mark where the power comes in. Circuit tells you where an extra feed wire would help.',
    words: 'base feed voltage drop braid copper tape electricity slow test sheet joints',
    related: ['find-problems', 'export', 'routed-materials'],
    tool: 'builder/power',
    body: `<ol class="hg-howto">
      <li>Right-click the piece with your power base and choose <b>Power base here</b>. It shows as <b>B</b>.</li>
      <li>The panel says whether a stretch between feeds is too long. For plastic track that is more than 10 m or 15 joints.</li>
      <li>Add the taps it suggests, or right-click a piece and choose <b>Power tap here</b>. They show as T1, T2 and so on.</li>
    </ol>
    <p>After wiring, measure the voltage at each point and type it in the <b>Test sheet</b>. A lane more than 1 V below the power base is marked: look for a bad joint there, or add a tap. The PDF report has the sheet too.</p>
    <p class="hg-tip"><b>Good to know:</b> the limits are rules of thumb. You can change them in the panel.</p>`,
  },
  {
    id: 'lengths',
    title: 'Lengths and lanes',
    note: 'The length of each lane and the space your track needs.',
    words: 'lap footprint size metres feet inches total centreline difference surface area smallest room',
    related: ['close-loop', 'measure', 'settings'],
    tool: 'builder/lengths',
    body: `<ul class="hg-list">
      <li>The length per lane appears once the track is one closed loop.</li>
      <li><b>Smallest room it fits in</b> is the smallest rectangle at any angle, and how far to turn the track for it.</li>
      <li><b>Track surface</b> is what the track covers, and <b>Free space left</b> what remains of your space guide.</li>
      <li>Loops side by side, such as four lanes made of two double tracks, each get their lane lengths. The longest loop comes first.</li>
    </ul>
    <p>When one lane is longer, the Track sheet says by how much. A crossover evens that out: each car drives both lanes, and the lap shown is the average.</p>
    <p><b>Show on track</b>, beside Lap per lane, draws each lane in its colour. Click a lane's colour dot to choose another; Live preview cars use the same colours. <b>Reset lane colours</b> brings back the usual ones.</p>
    <p>Prefer feet and inches? Choose <b>Imperial</b> in Settings.</p>`,
  },
  {
    id: 'view-3d',
    title: 'Seeing the track in 3D',
    note: 'Look at heights, slopes and bridges from every side.',
    words: '3d view three dimensional orbit turn tilt camera bridge slope height perspective',
    related: ['preview', 'measure'],
    body: `<p>Click <b>3D</b> beside the zoom controls, or press <kbd>3</kbd>. Click it again to go back to the plan.</p>
    <ul class="hg-list">
      <li><b>Drag</b> to turn and tilt. <b>Shift</b> and drag, or drag with the right button, to move. Scroll to zoom.</li>
      <li><b>Fit track</b>, or a double-click, shows everything again.</li>
      <li>Click a piece to select it, then use the edit bar and the tools on the right as usual. The 3D view follows every change.</li>
      <li><b>▶ Live preview</b> runs its cars here too, up and down the slopes.</li>
    </ul>
    <p>To move or join pieces by hand, go back to the plan. The legs under raised track and the height of trackside items are only an impression.</p>`,
  },
  {
    id: 'update-pieces',
    title: 'Updating older pieces',
    note: 'Bring a saved track up to date when a track pack gets better sizes.',
    words: 'update old older pieces newer version pack correction resize size changed',
    related: ['close-loop', 'parts'],
    body: `<p>A saved track keeps the pieces as they were when you laid them. When a pack has better sizes since then, <b>Update older pieces</b> appears above the track.</p>
    <ul class="hg-list">
      <li>Click it to see what changes, and whether every joint still fits, before you decide.</li>
      <li>The track is laid again from the first piece, so it can shift a little on the table.</li>
      <li><b>Undo</b> puts the old pieces back.</li>
    </ul>
    <p>A piece that was split into two different ones cannot be updated by itself: delete it and lay the new one.</p>`,
  },
  {
    id: 'parts',
    title: 'Parts and shopping list',
    note: 'What this track needs, what you have, and what is left to buy.',
    words: 'need own inventory csv count stock missing',
    related: ['you-own', 'export'],
    tool: 'builder/parts',
    body: `<ul class="hg-list">
      <li>The <b>Parts</b> tab of the Track sheet compares what the track needs with what you own.</li>
      <li>Type a number under <b>Own</b>. It counts for every track. Different pieces that share an order number each have their own count.</li>
      <li><b>I own these</b>, in the edit bar, counts the selected pieces as yours. It raises your numbers where needed and never lowers them.</li>
      <li><b>Show to buy</b>, above the track, colours the pieces you still have to buy. Click it again to turn it off.</li>
      <li><b>Copy shopping list</b> or <b>Save as CSV</b> gives you the list to take along.</li>
      <li>In the <b>Parts list</b> panel, click a line to find those pieces on the track.</li>
    </ul>`,
  },
  {
    id: 'preview',
    title: 'Live preview and lap times',
    note: 'Watch a car on every lane and see what lap times to expect.',
    words: 'drive animation speed tune profile acceleration braking scale playback',
    related: ['close-loop', 'timing'],
    tool: 'builder/car',
    body: `<p>Press <b>▶ Live preview</b> under the track. The loop has to be closed.</p>
    <ul class="hg-list">
      <li><b>Car size</b>: choose your scale, or type your own length and width.</li>
      <li><b>Tune profile</b>: choose Relaxed, Balanced or Aggressive, or set top speed, acceleration, braking and cornering yourself.</li>
      <li><b>Lap times</b> follow from that profile. Match it to your own cars for times that come close.</li>
    </ul>
    <p>It is an illustration, not a simulation: the motor, the tyres and the driver are not in it.</p>`,
  },
] as Guide[];
