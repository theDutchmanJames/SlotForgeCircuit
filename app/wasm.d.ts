// esbuild hands a .wasm file over as its bytes (loader: binary in desktop/build-app.cts).
declare module '*.wasm' {
  const bytes: Uint8Array;
  export default bytes;
}
