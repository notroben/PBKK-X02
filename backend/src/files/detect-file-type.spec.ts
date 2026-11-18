import { detectFileType } from './detect-file-type';

/** The first bytes of each kind of file, followed by some filler. */
const jpeg = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46,
]);
const png = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d,
]);
const webp = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0, 0, 0]),
  Buffer.from('WEBPVP8 '),
]);
const pdf = Buffer.from('%PDF-1.7\n1 0 obj');

describe('detectFileType', () => {
  it.each([
    ['a JPEG', jpeg, 'image/jpeg', 'jpg'],
    ['a PNG', png, 'image/png', 'png'],
    ['a WebP image', webp, 'image/webp', 'webp'],
    ['a PDF', pdf, 'application/pdf', 'pdf'],
  ])('recognises %s by its first bytes', (_name, bytes, mime, extension) => {
    expect(detectFileType(bytes)).toEqual({ mime, extension });
  });

  it.each([
    ['plain text', Buffer.from('this is not a picture')],
    ['text that is named like a PNG', Buffer.from('proof.png')],
    ['an HTML page', Buffer.from('<!doctype html><script>alert(1)</script>')],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ['a GIF', Buffer.from('GIF89a\u0001\u0000')],
    ['a Windows program', Buffer.from('MZ\u0090\u0000\u0003')],
    ['a zip archive', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0])],
    ['an empty file', Buffer.alloc(0)],
  ])('refuses %s', (_name, bytes) => {
    expect(detectFileType(bytes)).toBeNull();
  });

  describe('is not fooled by something that only looks a little like a file', () => {
    it('a RIFF container that is not WebP (a WAV sound)', () => {
      const wav = Buffer.concat([
        Buffer.from('RIFF'),
        Buffer.from([0x24, 0, 0, 0]),
        Buffer.from('WAVEfmt '),
      ]);

      expect(detectFileType(wav)).toBeNull();
    });

    it('a PNG signature cut short', () => {
      expect(detectFileType(png.subarray(0, 7))).toBeNull();
    });

    it('a JPEG signature cut short', () => {
      expect(detectFileType(jpeg.subarray(0, 2))).toBeNull();
    });

    it('a RIFF header with nothing after it', () => {
      expect(detectFileType(Buffer.from('RIFF'))).toBeNull();
    });

    it('a PDF whose header is not at the very start', () => {
      expect(detectFileType(Buffer.from('  %PDF-1.7'))).toBeNull();
    });

    it('a text file that starts with a letter that is also a signature byte', () => {
      // 0x25 is "%": only the whole "%PDF-" counts.
      expect(detectFileType(Buffer.from('%PNG percent sign'))).toBeNull();
    });
  });
});
