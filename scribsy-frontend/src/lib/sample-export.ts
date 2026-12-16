import type { SOAPNote } from "@/types";
import { SOAP_SECTIONS, SAMPLE_TRANSCRIPT } from "./sample-visit";

export async function createSampleDocument(
  soap: SOAPNote,
  options: {
    title?: string;
    subtitle?: string;
    plainText?: string;
    transcript?: string;
    loadFont?: (filename: string) => Promise<Uint8Array>;
  } = {},
) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  await Promise.all(
    [
      ["plex-sans-regular", "PlexSans", "normal"],
      ["plex-sans-semibold", "PlexSans", "bold"],
      ["plex-mono", "PlexMono", "normal"],
    ].map(async ([file, family, weight]) => {
      const bytes = options.loadFont
        ? await options.loadFont(`${file}.ttf`)
        : await (async () => {
            const response = await fetch(`/fonts/${file}.ttf`);
            if (!response.ok)
              throw new Error("Sample export font unavailable.");
            return new Uint8Array(await response.arrayBuffer());
          })();
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 8192) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      }
      doc.addFileToVFS(`${file}.ttf`, binary);
      doc.addFont(`${file}.ttf`, family, weight);
    }),
  );
  const ink = "#13213A",
    muted = "#52647E",
    blue = "#244DC8",
    rule = "#DCE4EF";
  const left = 46,
    right = 566,
    pageBottom = 732;
  let y = 104;
  function font(
    family: "PlexSans" | "PlexMono",
    weight: "normal" | "bold",
    size: number,
    color: string,
  ) {
    doc.setFont(family, weight);
    doc.setFontSize(size);
    doc.setTextColor(color);
  }
  function header() {
    doc.setFillColor(blue);
    doc.roundedRect(left, 34, 23, 23, 6, 6, "F");
    doc.setLineWidth(1.5);
    doc.setDrawColor("#FFFFFF");
    doc.lines(
      [
        [4, 0],
        [2, -7],
        [5, 13],
        [2, -6],
        [4, 0],
      ],
      left + 3,
      46,
    );
    font("PlexSans", "bold", 18, ink);
    doc.text("Scribsy", left + 30, 52);
    doc.setFillColor("#EAF0FF");
    doc.roundedRect(right - 212, 35, 212, 21, 5, 5, "F");
    font("PlexMono", "normal", 8, blue);
    doc.text("ILLUSTRATIVE SAMPLE / NOT REAL PATIENT DATA", right - 106, 48.5, {
      align: "center",
    });
    doc.setLineWidth(0.7);
    doc.setDrawColor(rule);
    doc.line(left, 73, right, 73);
    doc.line(left, 750, right, 750);
  }
  function space(height: number) {
    if (y + height <= pageBottom) return;
    doc.addPage();
    header();
    y = 101;
  }
  function lines(
    text: string,
    x: number,
    size: number,
    lineHeight: number,
    color: string,
    bold = false,
  ) {
    const setFont = () =>
      font("PlexSans", bold ? "bold" : "normal", size, color);
    setFont();
    const wrapped = doc.splitTextToSize(
      text.replace(/\r\n?/g, "\n"),
      right - x,
    ) as string[];
    for (const line of wrapped) {
      space(5);
      setFont();
      doc.text(line, x, y);
      y += lineHeight;
    }
  }
  header();
  lines(options.title || "Right ankle injury", left, 22, 26, ink, true);
  lines(options.subtitle || "Reviewed sample SOAP note", left, 10.5, 15, muted);
  y += 24;

  const sections = options.plainText
    ? [{ letter: "", title: "Clinical notes", key: "subjective" as const }]
    : SOAP_SECTIONS;
  for (const section of sections) {
    space(54);
    const x = section.letter ? left + 34 : left;
    if (section.letter) {
      doc.setFillColor("#EAF0FF");
      doc.roundedRect(left, y - 15, 22, 22, 3, 3, "F");
      font("PlexMono", "normal", 11, blue);
      doc.text(section.letter, left + 11, y, { align: "center" });
    }
    font("PlexSans", "bold", 12, ink);
    doc.text(section.title, x, y);
    y += 21;
    lines(
      options.plainText || soap[section.key] || "Not documented.",
      x,
      11,
      16,
      "#25354F",
    );
    y += 6;
    if (
      y + 80 < pageBottom &&
      (section !== sections.at(-1) || options.transcript)
    ) {
      doc.line(left, y, right, y);
    }
    y += 27;
  }
  if (
    options.transcript &&
    options.transcript.trim() !== options.plainText?.trim()
  ) {
    space(55);
    font("PlexSans", "bold", 12, ink);
    doc.text("Visit transcript", left, y);
    y += 21;
    lines(options.transcript, left, 10, 14.5, "#25354F");
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    font("PlexMono", "normal", 8, muted);
    doc.text("SCRIBSY SAMPLE", left, 766);
    doc.text(`PAGE ${page} OF ${pages}`, right, 766, { align: "right" });
  }
  return doc;
}

export async function exportSamplePDF(soap: SOAPNote) {
  const doc = await createSampleDocument(soap, {
    transcript: SAMPLE_TRANSCRIPT.map(
      ({ time, speaker, text }) => `${time}  ${speaker}: ${text}`,
    ).join("\n"),
  });
  doc.save("scribsy-sample-visit.pdf");
}
