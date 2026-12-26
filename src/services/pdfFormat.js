export const pdfType = 'application/pdf';
export const pdfLimits = { bytes: 32 * 1024 ** 2, pages: 150, sources: 12 };
export const isPdf = (file) => Boolean(file && (file.type === pdfType || /\.pdf$/i.test(file.name)));

export async function hasPdfHeader(file) {
  return /^%PDF-\d\.\d(?:[\r\n]|$)/.test(await file.slice(0, 16).text());
}

