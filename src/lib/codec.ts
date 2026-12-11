export const CHUNK_LIMIT = 160;

export function encodeChunk(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

export function decodeChunk(value: string): string {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function splitText(text: string): string[] {
  const parts: string[] = [];
  let buffer = "";
  for (const char of text) {
    const next = buffer + char;
    if (encodeChunk(next).length > CHUNK_LIMIT) {
      if (!buffer) throw new Error("A közös adat egy darabja túl nagy.");
      parts.push(buffer);
      buffer = char;
    } else {
      buffer = next;
    }
  }
  if (buffer) parts.push(buffer);
  return parts.length > 0 ? parts : ["{}"];
}
