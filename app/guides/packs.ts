// Help: Track Packs.
import type { Guide } from './start.ts';
export default [
  {
    id: 'packs',
    title: 'Track Packs',
    note: 'The pieces of every brand with their sizes, and packs of your own.',
    words: 'brand carrera scalextric ninco scx afx policar catalogue share gallery remove',
    related: ['you-own', 'own-pieces', 'piece-list'],
    tool: 'packs',
    body: `<ol class="hg-howto">
      <li>Choose a pack at the top.</li>
      <li>Pick a piece on the left. The drawing shows its size, and the right side what is known about it.</li>
      <li><b>Add to the track</b> places it. <b>Build with this pack</b> opens the whole pack in the builder.</li>
    </ol>
    <h4>Packs of your own</h4>
    <ul class="hg-list">
      <li><b>＋ New pack</b> starts one. <b>Import pack…</b> adds one somebody sent you.</li>
      <li><b>Export pack</b> saves a file to share.</li>
      <li><b>Delete pack</b> removes a pack you made. Tracks that use its pieces keep them.</li>
    </ul>
    <p>Built-in packs cannot be changed or deleted. Copy a piece into your own pack to change it.</p>`,
  },
  {
    id: 'you-own',
    title: 'Counting what you own',
    note: 'Type how many you have of a piece, once. Every track then knows what is missing.',
    words: 'inventory stock quantity how many collection shopping',
    related: ['parts', 'packs'],
    tool: 'packs',
    body: `<ol class="hg-howto">
      <li>Choose your pack and pick a piece.</li>
      <li>Type the number in <b>You own</b>.</li>
      <li>Do the same for the other pieces you have.</li>
    </ol>
    <p>The piece list in the builder then shows how many you have left, and the <b>Parts</b> tab what you still need to buy.</p>
    <p>Quicker: lay the track you have, select it all and choose <b>I own these</b> in the edit bar. Then <b>Show to buy</b>, above the track, colours every piece you add beyond them.</p>
    <p class="hg-tip"><b>Tip:</b> you do not have to copy a piece, or make a pack, to count it. Use the built-in pack as your inventory.</p>`,
  },
  {
    id: 'own-pieces',
    title: 'Making your own pieces',
    note: 'For a piece that is not in a pack: type in what you measure, or start from one that is close.',
    words: 'custom create radius width length lane changer border standard',
    related: ['packs', 'piece-list'],
    tool: 'packs',
    body: `<ul class="hg-list">
      <li><b>＋ New piece</b>, in your own pack: choose a straight, curve, lane changer or border and type its sizes.</li>
      <li><b>Copy &amp; adjust</b>, on any piece, starts from its measurements. For a piece with only a picture they are an estimate, so measure yours.</li>
      <li><b>Edit measurements</b> changes a piece in your pack. Pieces already on the open track change too, and are joined again.</li>
      <li><b>Pack measurements…</b> sets the road width, lanes and spacing for the whole pack, and suggests the standard straights and curves.</li>
    </ul>
    <h4>What to measure</h4>
    <p>The road width, the distance between the slots, and the length. For a curve: the radius to the <b>inner edge</b> of the road, and the angle. If twelve of them make a full circle, each is 30°.</p>`,
  },
] as Guide[];
