/** Read the file locally so the candidate can edit the text before sharing it. */
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_TEXT = 50_000;
const TOO_LONG = "Use a shorter resume of up to 50,000 characters, or paste the relevant sections.";

async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdf.getDocument({ data: bytes, useSystemFonts: false, disableFontFace: true });
  try {
    const document = await task.promise;
    if (document.numPages > 20) throw new Error(TOO_LONG);
    let result = "";
    for (let i = 1; i <= document.numPages; i++) {
      const page = await document.getPage(i);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ("str" in item) result += item.str + (item.hasEOL ? "\n" : " ");
        if (result.length > MAX_TEXT) throw new Error(TOO_LONG);
      }
      result += "\n";
      page.cleanup();
    }
    return result;
  } finally {
    await task.destroy();
  }
}

async function docxText(bytes: Uint8Array): Promise<string> {
  const { Unzip, UnzipInflate } = await import("fflate");
  // Only decompress the document body. Never render embedded HTML or links.
  const decoder = new TextDecoder();
  let xml = "";
  const archive = new Unzip((entry) => {
    if (entry.name !== "word/document.xml") return;
    entry.ondata = (error, chunk, final) => {
      if (error) throw error;
      xml += decoder.decode(chunk, { stream: !final });
      if (xml.length > MAX_BYTES) throw new Error(TOO_LONG);
    };
    entry.start();
  });
  archive.register(UnzipInflate);
  for (let offset = 0; offset < bytes.length; offset += 4096) {
    archive.push(bytes.subarray(offset, offset + 4096), offset + 4096 >= bytes.length);
  }
  if (!xml || /<!DOCTYPE/i.test(xml)) throw new Error("Invalid document");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("Invalid document");
  return Array.from(doc.getElementsByTagNameNS("*", "p"), paragraph =>
    Array.from(paragraph.getElementsByTagNameNS("*", "t"), node => node.textContent).join("")
  ).join("\n");
}

export async function readResume(file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error("Choose a resume smaller than 5 MB.");
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !["pdf", "docx", "txt"].includes(extension)) {
    throw new Error("Choose a PDF, DOCX or TXT file, or paste the text below.");
  }
  let text: string;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    text = extension === "pdf" ? await pdfText(bytes) : extension === "docx" ? await docxText(bytes) : new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    if (error instanceof Error && error.message === TOO_LONG) throw error;
    throw new Error("Couldn’t read this file. Try an unlocked PDF, DOCX or plain text, or paste the text below.");
  }
  const cleaned = text.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (cleaned.length > MAX_TEXT) throw new Error(TOO_LONG);
  if (cleaned.length < 40 || cleaned.includes("\0")) throw new Error("Too little readable text. For a scanned resume, paste the text below.");
  return cleaned;
}
