import type { MeshStandardMaterial } from 'three'
import { canvas, clamp01, random, repeating, shareTexture, smooth, TAU } from './geometry'

type Finish = 'wood' | 'bark' | 'tile' | 'stone' | 'pavers' | 'moss' | 'washi' | 'tatami'

function noiseGrid(size: number, seed: number) {
  const grid = Float32Array.from({ length: size * size }, random(seed))
  return (u: number, v: number) => {
    const x = u * size
    const y = v * size
    const i = Math.floor(x)
    const j = Math.floor(y)
    const a = smooth(0, 1, x - i)
    const b = smooth(0, 1, y - j)
    const next = (i + 1) % size
    const top = grid[j * size + i] * (1 - a) + grid[j * size + next] * a
    const row = (j + 1) % size * size
    const bottom = grid[row + i] * (1 - a) + grid[row + next] * a
    return top * (1 - b) + bottom * b
  }
}

const heightAt: Record<Finish, (u: number, v: number, coarse: number, grain: number) => number> = {
  wood: (u, v, n, g) => {
    const curl = u + 0.019 * Math.sin(v * TAU + u * TAU * 2) + 0.004 * Math.sin(v * TAU * 3)
    return 0.27 * Math.sin(curl * TAU * 24) + 0.17 * Math.sin(curl * TAU * 67) + 0.11 * Math.sin(curl * TAU * 151) + n * 0.08 + g * 0.09
  },
  bark: (u, v, n, g) => {
    const warp = u + 0.021 * Math.sin(v * TAU * 2) + 0.018 * n
    const grooves = (0.5 + 0.5 * Math.cos(warp * TAU * 23 + v * TAU)) ** 5
    const lenticels = (0.5 + 0.5 * Math.sin(v * TAU * 44 + Math.sin(u * TAU * 4))) ** 9
    return -grooves * 0.77 + lenticels * (0.42 - n * 0.59) + 0.28 * g + 0.12 * Math.cos(warp * TAU * 51)
  },
  tile: (u, v, n, g) => 0.15 * Math.sin((v + n * 0.009) * TAU * 44) + n * 0.24 + g * 0.19 + 0.10 * Math.cos(u * TAU * 52),
  stone: (_u, _v, n, g) => n * 0.31 + g * 0.26 - (1 - g) ** 5 * 0.17,
  pavers: (u, v, n, g) => {
    const edge = Math.min(u, 1 - u, v, 1 - v)
    return 0.86 * smooth(0.009, 0.044, edge + (g - 0.5) * 0.010) + n * 0.22 + g * 0.23
  },
  moss: (_u, _v, n, g) => n * 0.41 + g * 0.33 + n * g ** 3 * 0.63,
  washi: (u, v, n, g) => {
    const fibre = (0.5 + 0.5 * Math.sin((u + v * 2) * TAU * 81 + n * 2)) ** 12
    return fibre * g * 0.16 + n * 0.09 + g * 0.13
  },
  tatami: (u, v, n, g) => {
    const straw = Math.sin(u * TAU * 97 + Math.sin(v * TAU * 33) * 0.50)
    return straw * 0.25 + Math.sin(v * TAU * 33) * 0.13 + n * 0.09 + g * 0.16
  },
}

const maps = new Map<Finish, ReturnType<typeof buildMaps>>()

function buildMaps(finish: Finish) {
  const size = finish === 'bark' ? 1024 : 512
  const normal = canvas(size)
  const roughness = canvas(size)
  const tangent = normal.ctx.createImageData(size, size)
  const rough = roughness.ctx.createImageData(size, size)
  const relief = new Float32Array(size * size)
  const coarse = noiseGrid(16, 7401)
  const grain = noiseGrid(128, 1942)
  const sample = heightAt[finish]
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const i = y * size + x
      const n = coarse(u, v)
      const g = grain(u, v)
      const h = relief[i] = sample(u, v, n, g)
      const tactile = clamp01(0.70 + n * 0.19 + g * 0.15 - h * 0.10) * 255
      const rgba = i * 4
      rough.data[rgba] = rough.data[rgba + 1] = rough.data[rgba + 2] = tactile
      rough.data[rgba + 3] = 255
    }
  }
  for (let y = 0; y < size; y++) {
    const above = (y + size - 1) % size * size
    const below = (y + 1) % size * size
    const row = y * size
    for (let x = 0; x < size; x++) {
      const dx = (relief[row + (x + size - 1) % size] - relief[row + (x + 1) % size]) * 1.65
      const dy = (relief[below + x] - relief[above + x]) * 1.65
      const n = 127.5 / Math.hypot(dx, dy, 1)
      const i = (row + x) * 4
      tangent.data[i] = 127.5 + dx * n
      tangent.data[i + 1] = 127.5 + dy * n
      tangent.data[i + 2] = 127.5 + n
      tangent.data[i + 3] = 255
    }
  }
  normal.ctx.putImageData(tangent, 0, 0)
  roughness.ctx.putImageData(rough, 0, 0)
  return { normalMap: shareTexture(repeating(normal.el, false)), roughnessMap: shareTexture(repeating(roughness.el, false)) }
}

export function surfaceDetail<T extends MeshStandardMaterial>(material: T, finish: Finish, strength: number) {
  let detail = maps.get(finish)
  if (!detail) {
    detail = buildMaps(finish)
    maps.set(finish, detail)
  }
  material.normalMap = detail.normalMap
  material.roughnessMap = detail.roughnessMap
  material.normalScale.setScalar(strength)
  return material
}
