// Loads the PDF library and its fonts (about 2 MB) the first time a PDF is made,
// instead of on every start. PDF reports and panel assembly sheets call load() first.

let loading: Promise<unknown> | null = null;
function script(src: string) {
  return new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = src;
    tag.onload = resolve;
    tag.onerror = () => reject(Error('The PDF library could not be loaded. Reload Circuit and try again.'));
    document.head.append(tag);
  });
}
function load() {
  if (globalThis.jspdf?.jsPDF && globalThis.SlotForgePdfFonts) return Promise.resolve();
  loading ??= script('vendor/jspdf.umd.min.js')
    .then(() => script('vendor/pdf-fonts.js'))
    .catch(e => {
      loading = null;
      throw e;
    });
  return loading;
}
// Stand-ins handed to the PDF modules when they load; they reach the real library once loaded.
/** @type jsPDF's constructor, typed loosely: the library itself has no types here. */
const jsPDF: any = function (options?: Record<string, any>) {
  if (!globalThis.jspdf?.jsPDF) throw Error('The PDF library is not loaded yet.');
  return new globalThis.jspdf.jsPDF(options);
};
const fonts = {
  get regular() {
    return globalThis.SlotForgePdfFonts?.regular;
  },
  get bold() {
    return globalThis.SlotForgePdfFonts?.bold;
  },
};
export { load, jsPDF, fonts };
