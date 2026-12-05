import type { ScoreLine } from "../model/score";
import { renderLine, renderRhythmLine, SCORE_INK, SCORE_PAPER } from "./render";

const EXPORT_MEASURES_PER_LINE = 4;

/** The screen shows two measures per line for readability; print lays out four. */
function reflowForPrint(lines: ScoreLine[]): ScoreLine[] {
  const measures = lines.flatMap((line) => line.measures);
  if (!measures.length) return lines;
  const out: ScoreLine[] = [];
  for (let index = 0; index < measures.length; index += EXPORT_MEASURES_PER_LINE) {
    const chunk = measures
      .slice(index, index + EXPORT_MEASURES_PER_LINE)
      .map((measure) => ({ cells: measure.cells }));
    while (chunk.length < EXPORT_MEASURES_PER_LINE) chunk.push({ cells: [] });
    out.push({ measures: chunk });
  }
  return out;
}

export async function downloadScore(
  lines: ScoreLine[],
  numerator: number,
  denominator: number,
  kind: "png" | "pdf",
) {
  await downloadLines(reflowForPrint(lines), (box, line) => renderLine(box, line, numerator, denominator, SCORE_INK, SCORE_PAPER), kind, "琴房乐谱");
}

export async function downloadRhythm(
  lines: ScoreLine[],
  numerator: number,
  denominator: number,
  kind: "png" | "pdf",
) {
  await downloadLines(reflowForPrint(lines), (box, line) => renderRhythmLine(box, line, numerator, denominator, SCORE_INK, SCORE_PAPER), kind, "琴房节奏");
}

async function downloadLines(
  lines: ScoreLine[],
  renderOne: (box: HTMLDivElement, line: ScoreLine) => void,
  kind: "png" | "pdf",
  name: string,
) {
  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.left = "-10000px";
  host.style.top = "0";
  document.body.append(host);
  try {
    const svgs: SVGSVGElement[] = [];
    for (const line of lines) {
      const box = document.createElement("div");
      host.append(box);
      renderOne(box, line);
      const svg = box.querySelector("svg");
      if (svg) svgs.push(svg);
    }
    if (!svgs.length) return;
    const images = await Promise.all(svgs.map(loadSvg));
    const pad = 36;
    const gap = 28;
    const width = Math.max(...images.map((image) => image.naturalWidth)) + pad * 2;
    const height = pad * 2 + images.reduce((sum, image) => sum + image.naturalHeight, 0) + gap * Math.max(0, images.length - 1);
    const canvas = document.createElement("canvas");
    const scale = 2;
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.scale(scale, scale);
    context.fillStyle = "#f7f1e8";
    context.fillRect(0, 0, width, height);
    let y = pad;
    for (const image of images) {
      context.drawImage(image, pad, y, image.naturalWidth, image.naturalHeight);
      y += image.naturalHeight + gap;
    }
    if (kind === "png") {
      const png = await blobOf(canvas, "image/png");
      if (png) saveBlob(png, `${name}.png`);
      return;
    }
    const jpeg = await blobOf(canvas, "image/jpeg", 0.92);
    if (!jpeg) return;
    saveBlob(pdfFromJpeg(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height), `${name}.pdf`);
  } finally {
    host.remove();
  }
}

function loadSvg(svg: SVGSVGElement): Promise<HTMLImageElement> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  if (!clone.getAttribute("xmlns")) clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const xml = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("svg"));
    };
    image.src = url;
  });
}

function blobOf(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function pdfFromJpeg(jpeg: Uint8Array, pixelWidth: number, pixelHeight: number): Blob {
  const pageWidth = 792;
  const pageHeight = Math.max(240, Math.round((pageWidth * pixelHeight) / Math.max(1, pixelWidth)));
  const content = `q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Im0 Do\nQ\n`;
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [encoder.encode("%PDF-1.4\n")];
  const offsets = [0];
  const add = (source: string) => {
    offsets.push(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    chunks.push(encoder.encode(source));
  };
  add("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  add("2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R] >>\nendobj\n");
  add(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>\nendobj\n`);
  add(`4 0 obj\n<< /Length ${encoder.encode(content).length} >>\nstream\n${content}endstream\nendobj\n`);
  offsets.push(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  chunks.push(encoder.encode(`5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`));
  chunks.push(jpeg);
  chunks.push(encoder.encode("\nendstream\nendobj\n"));
  const start = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  let xref = "xref\n0 6\n0000000000 65535 f \n";
  for (let index = 1; index <= 5; index += 1) xref += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  xref += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  chunks.push(encoder.encode(xref));
  const size = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const copy = new ArrayBuffer(size);
  const view = new Uint8Array(copy);
  let offset = 0;
  for (const chunk of chunks) {
    view.set(chunk, offset);
    offset += chunk.length;
  }
  return new Blob([copy], { type: "application/pdf" });
}
