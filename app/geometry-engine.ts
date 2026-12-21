// The geometry library (Manifold, as WebAssembly), in a script of its own: app/geometry.bundle.js. The page
// loads it after it has started (app.ts), so it never delays the start. The WebAssembly is inside the script,
// so it also loads when Circuit is opened straight from disk.
import Module from 'manifold-3d';
import wasmBinary from 'manifold-3d/manifold.wasm';

// manifold-3d's types leave out the Emscripten options. locateFile stops it from working out the address of its
// .wasm file, which a plain script has no way to do; the bytes are here already.
const start = Module as unknown as (options: {
  wasmBinary: Uint8Array;
  locateFile(name: string): string;
}) => ReturnType<typeof Module>;
(globalThis as unknown as { SlotForgeGeometry: ReturnType<typeof Module> }).SlotForgeGeometry = start({
  wasmBinary,
  locateFile: name => name,
}).then(m => {
  m.setup();
  return m;
});
