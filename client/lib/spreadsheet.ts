// Reads the first sheet of an Excel (.xlsx) or CSV file as rows of text, in the browser.
// An .xlsx file is a zip of XML files, and browsers can already do both, so no library is needed.

const MAX_BYTES = 5 * 1024 * 1024;

export async function readSpreadsheet(file: File): Promise<string[][]> {
  if (file.size > MAX_BYTES) throw new Error("Fichier trop volumineux (5 Mo maximum).");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  // Old .xls files start with D0 CF: another format, that Excel converts in one click.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error("Ancien format Excel : enregistrez le fichier en .xlsx, puis réessayez.");
  try {
    return isZip ? await readXlsx(bytes) : parseCsv(decodeText(bytes));
  } catch {
    throw new Error("Ce fichier n'a pas pu être lu. Utilisez un fichier Excel (.xlsx) ou CSV.");
  }
}

// Excel in French saves CSV files in Windows-1252, not UTF-8.
function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function parseCsv(text: string): string[][] {
  const firstLine = text.slice(0, text.search(/[\r\n]|$/));
  const separator = [";", "\t", ","].reduce((best, s) => (firstLine.split(s).length > firstLine.split(best).length ? s : best));
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') value += text[++i];
      else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"') quoted = true;
    else if (c === separator) {
      row.push(value);
      value = "";
    } else if (c === "\n") {
      rows.push([...row, value.replace(/\r$/, "")]);
      row = [];
      value = "";
    } else value += c;
  }
  if (value || row.length) rows.push([...row, value]);
  return rows;
}

async function unzip(bytes: Uint8Array): Promise<(name: string) => Promise<string | null>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The list of files is at the end of the archive.
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip");
  const entries = new Map<string, { method: number; size: number; offset: number }>();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const nameLength = view.getUint16(at + 28, true);
    entries.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async (name) => {
    const entry = entries.get(name);
    if (!entry) return null;
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
    const data = bytes.slice(start, start + entry.size);
    if (entry.method === 0) return new TextDecoder().decode(data);
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  };
}

// "C7" → 2
function columnIndex(ref: string): number {
  let index = 0;
  for (const c of ref.replace(/\d+$/, "")) index = index * 26 + c.charCodeAt(0) - 64;
  return index - 1;
}

async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const read = await unzip(bytes);
  const xml = async (name: string) => {
    const text = await read(name);
    return text === null ? null : new DOMParser().parseFromString(text, "application/xml");
  };
  const all = (node: Document | Element, tag: string) => [...node.getElementsByTagNameNS("*", tag)];

  // The first sheet as Excel shows it, which is not always called sheet1.xml.
  const relId = [...(all((await xml("xl/workbook.xml"))!, "sheet")[0]?.attributes ?? [])].find((a) => a.localName === "id" && a.prefix)?.value;
  const rels = await xml("xl/_rels/workbook.xml.rels");
  const target = rels && all(rels, "Relationship").find((r) => r.getAttribute("Id") === relId)?.getAttribute("Target");
  const sheet = await xml(target ? (target.startsWith("/") ? target.slice(1) : `xl/${target}`) : "xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error("no sheet");

  const textOf = (node: Element) => all(node, "t").filter((t) => (t.parentNode as Element).localName !== "rPh").map((t) => t.textContent ?? "").join("");
  const strings = await xml("xl/sharedStrings.xml");
  const shared = strings ? all(strings, "si").map(textOf) : [];

  return all(sheet, "row").map((r) => {
    const row: string[] = [];
    for (const [i, c] of all(r, "c").entries()) {
      const ref = c.getAttribute("r");
      const type = c.getAttribute("t");
      const value = type === "inlineStr" ? textOf(c) : (all(c, "v")[0]?.textContent ?? "");
      row[ref ? columnIndex(ref) : i] = type === "s" ? (shared[Number(value)] ?? "") : value;
    }
    return Array.from(row, (v) => v ?? "");
  });
}
