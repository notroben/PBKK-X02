/** What a file turned out to be, judged by its own first bytes. */
export interface DetectedFileType {
  /** The `Content-Type` it will be served with. Never taken from the client. */
  mime: string;
  /** The file extension it is stored under (no dot). */
  extension: string;
}

const JPEG: DetectedFileType = { mime: 'image/jpeg', extension: 'jpg' };
const PNG: DetectedFileType = { mime: 'image/png', extension: 'png' };
const WEBP: DetectedFileType = { mime: 'image/webp', extension: 'webp' };
const PDF: DetectedFileType = { mime: 'application/pdf', extension: 'pdf' };

/** Whether `buffer` holds `bytes` starting at `offset`. */
function startsWith(buffer: Buffer, bytes: number[], offset = 0): boolean {
  if (buffer.length < offset + bytes.length) return false;
  return bytes.every((byte, index) => buffer[offset + index] === byte);
}

/** The characters of a signature written as text, as byte values. */
const ascii = (text: string): number[] =>
  [...text].map((character) => character.charCodeAt(0));

/**
 * Looks at the first bytes of an upload and says what it is: a JPEG, a PNG, a WebP image or a PDF,
 * or `null` for anything else. **This is the only judge of a file's type** (design §6.4). The name
 * the client gave and the `Content-Type` it declared are both written by the client, so a text
 * file renamed `proof.png` would pass them; its first bytes cannot be faked that easily.
 *
 * This checks the signature at the start of the file, not that the whole file is valid. That is
 * enough here: the file is only ever served back with its detected type and `nosniff`, under a
 * policy that stops it running anything, and a person (staff) looks at it.
 */
export function detectFileType(buffer: Buffer): DetectedFileType | null {
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return JPEG;
  if (startsWith(buffer, [0x89, ...ascii('PNG'), 0x0d, 0x0a, 0x1a, 0x0a])) {
    return PNG;
  }
  // A WebP is a RIFF container: "RIFF", four bytes of size, then "WEBP".
  if (
    startsWith(buffer, ascii('RIFF')) &&
    startsWith(buffer, ascii('WEBP'), 8)
  ) {
    return WEBP;
  }
  if (startsWith(buffer, ascii('%PDF-'))) return PDF;
  return null;
}
