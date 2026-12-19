export const COMPRESSED_EXTENSIONS = ['ani', 'mod', 'gph', 'evt', 'wdb', 'dta', 'bin', 'json']

const compressedPattern = new RegExp(`\\.(${COMPRESSED_EXTENSIONS.join('|')})$`, 'i')

export const isCompressed = (path: string): boolean => compressedPattern.test(path)

export const isGzip = (bytes: Uint8Array): boolean => bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
