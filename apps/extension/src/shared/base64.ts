/** String.fromCodePoint takes a limited number of arguments at once. */
const BLOCK_BYTES = 0x80_00

export function toBase64(bytes: Uint8Array): string {
  let binary = ""
  for (let start = 0; start < bytes.length; start += BLOCK_BYTES) {
    binary += String.fromCodePoint(
      ...bytes.subarray(start, start + BLOCK_BYTES)
    )
  }
  return btoa(binary)
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.codePointAt(index) ?? 0
  }
  return bytes
}
