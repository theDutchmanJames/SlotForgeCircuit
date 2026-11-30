'use strict';
// For tests in Node: makes the PDF library available the way the page has it once pdf-library.js has
// loaded it (window.jspdf and window.SlotForgePdfFonts). Require this before making a PDF.
const jspdf = require('./vendor/jspdf.umd.min.js');
globalThis.jspdf ??= jspdf;
globalThis.SlotForgePdfFonts ??= require('./vendor/pdf-fonts.js');
module.exports = jspdf;
