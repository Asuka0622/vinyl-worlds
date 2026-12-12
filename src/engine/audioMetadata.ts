export interface ParsedAudioMeta {
  title: string
  artist: string
  album: string
  lyrics: string
  coverDataUrl: string
  source: 'tags' | 'filename'
}

const utf8 = new TextDecoder('utf-8', { fatal: false })
const latin1 = new TextDecoder('iso-8859-1', { fatal: false })

function cleanTag(raw: string): string {
  return raw.replace(/\u0000+/g, '').replace(/[\r\n]+/g, '\n').trim()
}

function decodeText(bytes: Uint8Array, encoding: number): string {
  if (!bytes.length) return ''
  if (encoding === 0) return cleanTag(latin1.decode(bytes))
  if (encoding === 3) return cleanTag(utf8.decode(bytes))
  if (encoding === 1) {
    const isBE = bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff
    const isLE = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe
    const slice = isBE || isLE ? bytes.subarray(2) : bytes
    return cleanTag(new TextDecoder(isBE ? 'utf-16be' : 'utf-16le', { fatal: false }).decode(slice))
  }
  if (encoding === 2) return cleanTag(new TextDecoder('utf-16be', { fatal: false }).decode(bytes))
  return cleanTag(utf8.decode(bytes))
}

async function bytesToCoverDataUrl(bytes: Uint8Array, mime = 'image/jpeg'): Promise<string> {
  if (!bytes.length || bytes.length < 32) return ''
  try {
    const safeBytes = new Uint8Array(bytes.byteLength)
    safeBytes.set(bytes)
    const blob = new Blob([safeBytes], { type: mime.startsWith('image/') ? mime : 'image/jpeg' })
    const bitmap = await createImageBitmap(blob)
    const size = Math.min(1024, Math.max(bitmap.width, bitmap.height, 256))
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')!
    const scale = Math.max(size / bitmap.width, size / bitmap.height)
    const dw = bitmap.width * scale
    const dh = bitmap.height * scale
    ctx.drawImage(bitmap, (size - dw) / 2, (size - dh) / 2, dw, dh)
    bitmap.close()
    return canvas.toDataURL('image/jpeg', 0.9)
  } catch {
    return ''
  }
}

interface RawMeta {
  title?: string
  artist?: string
  album?: string
  lyrics?: string
  coverBytes?: Uint8Array
  coverMime?: string
}

function parseFlacPictureBlock(payload: Uint8Array): { bytes: Uint8Array; mime: string } | null {
  if (payload.length < 32) return null
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
  let c = 4 // picture type
  const mimeLen = view.getUint32(c, false); c += 4
  if (c + mimeLen + 4 > payload.length) return null
  const mime = latin1.decode(payload.subarray(c, c + mimeLen)); c += mimeLen
  const descLen = view.getUint32(c, false); c += 4 + descLen + 16
  if (c + 4 > payload.length) return null
  const dataLen = view.getUint32(c, false); c += 4
  if (dataLen <= 0 || c + dataLen > payload.length) return null
  return { bytes: payload.subarray(c, c + dataLen), mime: mime || 'image/jpeg' }
}

function parseVorbisComments(buf: Uint8Array, start: number, end: number, out: RawMeta) {
  if (start + 4 > end) return
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let c = start
  const vendorLen = view.getUint32(c, true); c += 4 + vendorLen
  if (c + 4 > end) return
  const count = view.getUint32(c, true); c += 4
  for (let i = 0; i < count && c + 4 <= end; i++) {
    const len = view.getUint32(c, true); c += 4
    if (len <= 0 || c + len > end) break
    const entry = utf8.decode(buf.subarray(c, c + len))
    c += len
    const eq = entry.indexOf('=')
    if (eq <= 0) continue
    const key = entry.slice(0, eq).toUpperCase()
    const val = entry.slice(eq + 1)
    if (key === 'TITLE' && val.trim()) out.title = cleanTag(val)
    else if (key === 'ARTIST' && val.trim()) out.artist = cleanTag(val)
    else if (key === 'ALBUM' && val.trim()) out.album = cleanTag(val)
    else if ((key === 'LYRICS' || key === 'UNSYNCEDLYRICS') && val.trim()) out.lyrics = cleanTag(val)
    else if (key === 'METADATA_BLOCK_PICTURE' && !out.coverBytes && val.length > 40) {
      try {
        const bin = atob(val.trim())
        const raw = new Uint8Array(bin.length)
        for (let k = 0; k < bin.length; k++) raw[k] = bin.charCodeAt(k)
        const pic = parseFlacPictureBlock(raw)
        if (pic) { out.coverBytes = pic.bytes; out.coverMime = pic.mime }
      } catch {
        // Ignore malformed picture comment
      }
    }
  }
}

function parseId3v2(buf: Uint8Array): RawMeta {
  if (buf.length < 10 || buf[0] !== 0x49 || buf[1] !== 0x44 || buf[2] !== 0x33) return {}
  const version = buf[3]
  const tagSize = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f)
  const limit = Math.min(buf.length, 10 + tagSize)
  let offset = 10
  if ((buf[5] & 0x40) && offset + 4 <= limit) {
    const extSize = ((buf[offset] & 0x7f) << 21) | ((buf[offset + 1] & 0x7f) << 14) | ((buf[offset + 2] & 0x7f) << 7) | (buf[offset + 3] & 0x7f)
    offset += Math.max(4, extSize)
  }
  const out: RawMeta = {}
  while (offset + 10 <= limit) {
    const id = latin1.decode(buf.subarray(offset, offset + 4))
    if (!/^[A-Z0-9]{4}$/.test(id)) break
    const size = version === 4
      ? ((buf[offset + 4] & 0x7f) << 21) | ((buf[offset + 5] & 0x7f) << 14) | ((buf[offset + 6] & 0x7f) << 7) | (buf[offset + 7] & 0x7f)
      : (buf[offset + 4] << 24) | (buf[offset + 5] << 16) | (buf[offset + 6] << 8) | buf[offset + 7]
    offset += 10
    if (size <= 0 || offset + size > limit) break
    const payload = buf.subarray(offset, offset + size)
    offset += size
    if (id === 'TIT2' && payload.length > 1) out.title = decodeText(payload.subarray(1), payload[0])
    else if (id === 'TPE1' && payload.length > 1) out.artist = decodeText(payload.subarray(1), payload[0])
    else if (id === 'TALB' && payload.length > 1) out.album = decodeText(payload.subarray(1), payload[0])
    else if (id === 'USLT' && payload.length > 5 && !out.lyrics) {
      const enc = payload[0]
      let cursor = 4
      const is16 = enc === 1 || enc === 2
      while (cursor < payload.length) {
        if (is16) {
          if (cursor + 1 < payload.length && payload[cursor] === 0 && payload[cursor + 1] === 0) { cursor += 2; break }
          cursor += 2
        } else {
          if (payload[cursor] === 0) { cursor += 1; break }
          cursor += 1
        }
      }
      if (cursor < payload.length) out.lyrics = decodeText(payload.subarray(cursor), enc)
    } else if (id === 'APIC' && payload.length > 16 && !out.coverBytes) {
      const enc = payload[0]
      let c = 1
      while (c < payload.length && payload[c] !== 0) c++
      const mime = latin1.decode(payload.subarray(1, c)) || 'image/jpeg'
      c += 2 // null + picture type byte
      const is16 = enc === 1 || enc === 2
      while (c < payload.length) {
        if (is16) {
          if (c + 1 < payload.length && payload[c] === 0 && payload[c + 1] === 0) { c += 2; break }
          c += 2
        } else {
          if (payload[c] === 0) { c += 1; break }
          c += 1
        }
      }
      if (c < payload.length) {
        out.coverBytes = payload.subarray(c)
        out.coverMime = mime
      }
    }
  }
  return out
}

function parseId3v1(tail: Uint8Array): RawMeta {
  if (tail.length < 128 || tail[0] !== 0x54 || tail[1] !== 0x41 || tail[2] !== 0x47) return {}
  return {
    title: cleanTag(latin1.decode(tail.subarray(3, 33))),
    artist: cleanTag(latin1.decode(tail.subarray(33, 63))),
    album: cleanTag(latin1.decode(tail.subarray(63, 93))),
  }
}

function parseFlac(buf: Uint8Array): RawMeta {
  if (buf.length < 8 || buf[0] !== 0x66 || buf[1] !== 0x4c || buf[2] !== 0x61 || buf[3] !== 0x43) return {}
  let offset = 4
  const out: RawMeta = {}
  while (offset + 4 <= buf.length) {
    const header = buf[offset]
    const last = Boolean(header & 0x80)
    const type = header & 0x7f
    const length = (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]
    offset += 4
    if (offset + length > buf.length) break
    if (type === 4) parseVorbisComments(buf, offset, offset + length, out)
    else if (type === 6 && !out.coverBytes) {
      const pic = parseFlacPictureBlock(buf.subarray(offset, offset + length))
      if (pic) { out.coverBytes = pic.bytes; out.coverMime = pic.mime }
    }
    offset += length
    if (last) break
  }
  return out
}

function parseOgg(buf: Uint8Array): RawMeta {
  if (buf.length < 32 || buf[0] !== 0x4f || buf[1] !== 0x67 || buf[2] !== 0x67 || buf[3] !== 0x53) return {}
  // Collect Vorbis/Opus comment packet payloads across first few Ogg pages
  const chunks: Uint8Array[] = []
  let offset = 0
  let pages = 0
  while (offset + 27 <= buf.length && pages < 12) {
    if (buf[offset] !== 0x4f || buf[offset + 1] !== 0x67 || buf[offset + 2] !== 0x67 || buf[offset + 3] !== 0x53) break
    const segCount = buf[offset + 26]
    if (offset + 27 + segCount > buf.length) break
    let bodyLen = 0
    for (let i = 0; i < segCount; i++) bodyLen += buf[offset + 27 + i]
    const bodyStart = offset + 27 + segCount
    if (bodyStart + bodyLen > buf.length) break
    chunks.push(buf.subarray(bodyStart, bodyStart + bodyLen))
    offset = bodyStart + bodyLen
    pages++
  }
  const total = chunks.reduce((sum, c) => sum + c.length, 0)
  const merged = new Uint8Array(total)
  let pos = 0
  for (const chunk of chunks) { merged.set(chunk, pos); pos += chunk.length }
  const out: RawMeta = {}
  // Search for \x03vorbis or OpusTags
  for (let i = 0; i + 8 < merged.length; i++) {
    if (merged[i] === 0x03 && latin1.decode(merged.subarray(i + 1, i + 7)) === 'vorbis') {
      parseVorbisComments(merged, i + 7, merged.length, out)
      break
    }
    if (merged[i] === 0x4f && latin1.decode(merged.subarray(i, i + 8)) === 'OpusTags') {
      parseVorbisComments(merged, i + 8, merged.length, out)
      break
    }
  }
  return out
}

function parseMp4(buf: Uint8Array): RawMeta {
  const out: RawMeta = {}
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const scan = (start: number, end: number) => {
    let offset = start
    while (offset + 8 <= end) {
      const size = view.getUint32(offset, false)
      const name = latin1.decode(buf.subarray(offset + 4, offset + 8))
      if (size < 8 || offset + size > end) break
      if (name === 'moov' || name === 'udta' || name === 'ilst') scan(offset + 8, offset + size)
      else if (name === 'meta') scan(offset + 12, offset + size)
      else if (name === '\u00a9nam' || name === '\u00a9ART' || name === '\u00a9alb' || name === '\u00a9lyr' || name === 'covr') {
        let inner = offset + 8
        while (inner + 16 <= offset + size) {
          const dSize = view.getUint32(inner, false)
          const dName = latin1.decode(buf.subarray(inner + 4, inner + 8))
          if (dSize < 16 || inner + dSize > offset + size) break
          if (dName === 'data') {
            if (name === 'covr' && !out.coverBytes) {
              const typeFlag = view.getUint32(inner + 8, false)
              out.coverBytes = buf.subarray(inner + 16, inner + dSize)
              out.coverMime = typeFlag === 14 ? 'image/png' : 'image/jpeg'
            } else {
              const text = cleanTag(utf8.decode(buf.subarray(inner + 16, inner + dSize)))
              if (name === '\u00a9nam' && text) out.title = text
              else if (name === '\u00a9ART' && text) out.artist = text
              else if (name === '\u00a9alb' && text) out.album = text
              else if (name === '\u00a9lyr' && text) out.lyrics = text
            }
            break
          }
          inner += dSize
        }
      }
      offset += size
    }
  }
  scan(0, buf.length)
  return out
}

export function parseFilename(fileName: string): { title: string; artist: string } {
  let base = fileName.replace(/\.[^.]+$/, '')
  base = base
    .replace(/^\s*\d{1,3}\s*[.\-_、]\s*/, '')
    .replace(/\s*[\[(（【]\s*(?:official\s*(?:audio|video|mv|lyric\s*video)|lyric\s*video|hq|hd|flac|320k(?:bps)?|mp3|wav|remaster(?:ed)?|live|ver\.?[^)\]}】]*)\s*[\])）】]/gi, '')
    .replace(/_[LMRS]$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()

  const sep = base.match(/^(.+?)\s+[-–—]\s+(.+)$/)
  if (sep) {
    return { artist: sep[1].trim(), title: sep[2].trim() }
  }
  return { title: base || fileName, artist: '' }
}

export async function parseAudioMetadata(file: File): Promise<ParsedAudioMeta> {
  const fromName = parseFilename(file.name)
  let tags: RawMeta = {}
  try {
    // Read up to 2.5 MB of header so large embedded high-res covers are captured
    const headBytes = new Uint8Array(await file.slice(0, Math.min(file.size, 2_621_440)).arrayBuffer())
    tags = parseId3v2(headBytes)
    if (!tags.title && !tags.artist && !tags.coverBytes) {
      const flac = parseFlac(headBytes)
      if (flac.title || flac.artist || flac.lyrics || flac.coverBytes) tags = flac
    }
    if (!tags.title && !tags.artist && !tags.coverBytes) {
      const ogg = parseOgg(headBytes)
      if (ogg.title || ogg.artist || ogg.lyrics || ogg.coverBytes) tags = ogg
    }
    if (!tags.title && !tags.artist && !tags.coverBytes) {
      const mp4 = parseMp4(headBytes)
      if (mp4.title || mp4.artist || mp4.lyrics || mp4.coverBytes) tags = mp4
    }
    if (!tags.title && file.size >= 128) {
      const tailBytes = new Uint8Array(await file.slice(file.size - 128).arrayBuffer())
      const v1 = parseId3v1(tailBytes)
      tags = { ...v1, ...tags }
    }
  } catch {
    // Clean fallback to filename
  }

  const coverDataUrl = tags.coverBytes ? await bytesToCoverDataUrl(tags.coverBytes, tags.coverMime) : ''
  const title = cleanTag(tags.title ?? '') || fromName.title
  const artist = cleanTag(tags.artist ?? '') || fromName.artist
  const album = cleanTag(tags.album ?? '')
  const lyrics = cleanTag(tags.lyrics ?? '')
  const hasTags = Boolean(tags.title || tags.artist || tags.lyrics || coverDataUrl)
  return { title, artist, album, lyrics, coverDataUrl, source: hasTags ? 'tags' : 'filename' }
}
