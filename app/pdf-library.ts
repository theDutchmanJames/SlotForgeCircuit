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
/** Text as jsPDF takes it: a string or lines. */
export type PdfText = string | PdfText[];
/** jsPDF's constructor options that the PDF modules pass. */
export interface PdfOptions {
  orientation?: string;
  unit?: string;
  format?: string;
  compress?: boolean;
  putOnlyUsedFonts?: boolean;
}
/** The parts of a jsPDF document the PDF modules use (the bundled library has no types here). */
export interface PdfDocument {
  internal: { pageSize: { getWidth(): number; getHeight(): number } };
  text(text: PdfText, ...rest: unknown[]): PdfDocument;
  addFileToVFS(filename: string, data: string): PdfDocument;
  addFont(filename: string, family: string, style: string): string;
  addImage(
    data: string,
    format: string,
    x: number,
    y: number,
    width: number,
    height: number,
    alias?: string,
    compression?: string
  ): PdfDocument;
  addPage(format?: string, orientation?: string): PdfDocument;
  getNumberOfPages(): number;
  getTextWidth(text: string): number;
  line(x1: number, y1: number, x2: number, y2: number): PdfDocument;
  lines(lines: number[][], x: number, y: number, scale?: number[], style?: string, closed?: boolean): PdfDocument;
  output(type: 'arraybuffer'): ArrayBuffer;
  rect(x: number, y: number, width: number, height: number, style?: string): PdfDocument;
  setDrawColor(...color: (number | string)[]): PdfDocument;
  setFillColor(...color: (number | string)[]): PdfDocument;
  setTextColor(...color: (number | string)[]): PdfDocument;
  setFont(family: string, style?: string): PdfDocument;
  setFontSize(size: number): PdfDocument;
  setLineWidth(width: number): PdfDocument;
  setPage(page: number): PdfDocument;
  setProperties(properties: Record<string, string>): PdfDocument;
  splitTextToSize(text: string, maxWidth: number): string[];
}
export type PdfConstructor = new (options?: PdfOptions) => PdfDocument;
// Stand-ins handed to the PDF modules when they load; they reach the real library once loaded.
const jsPDF = function (options?: PdfOptions) {
  if (!globalThis.jspdf?.jsPDF) throw Error('The PDF library is not loaded yet.');
  return new globalThis.jspdf.jsPDF(options);
} as unknown as PdfConstructor;
// The PDF modules call load() first, so the fonts are there when read.
const fonts = {
  get regular(): string {
    return globalThis.SlotForgePdfFonts?.regular as string;
  },
  get bold(): string {
    return globalThis.SlotForgePdfFonts?.bold as string;
  },
};
export { load, jsPDF, fonts };
