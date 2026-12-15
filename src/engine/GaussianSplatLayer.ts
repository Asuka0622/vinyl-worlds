import {
  BufferAttribute, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry,
  MathUtils, Matrix4, Mesh, ShaderMaterial, Sphere, Vector2, Vector3, type ColorRepresentation,
} from 'three'
import type { AudioFeatures } from '../types'
import { ATMOSPHERE_LAYER } from './PlanarMirror'

export interface GaussianSplat {
  x: number
  y: number
  z: number
  /** One standard deviation of each ellipse axis, in parent-space units. */
  rx: number
  ry: number
  roll: number
  phase: number
  color: ColorRepresentation
  opacity: number
  /** Extra linear radiance for splats such as lamp halos and plankton. */
  glow: number
  emergeAt: number
  drift?: number
}

type Quality = 'ultra' | 'balanced'

interface SplatOptions {
  /** Screen-space corner optics, excluded from mirror / AO like the 3D layer. */
  lens?: boolean
  renderOrder?: number
  drift?: number
  growthWidth?: number
  nearFade?: number
}

const vertexShader = /* glsl */ `
  attribute vec3 splatCenter;
  attribute vec4 shape;
  attribute vec3 tint;
  attribute vec4 optical;
  uniform float elapsed;
  uniform float growth;
  uniform float growthWidth;
  uniform float visibility;
  uniform float nearFade;
  uniform float drift;
  uniform vec2 resolution;
  uniform vec3 audio;
  varying vec2 kernel;
  varying vec4 light;
  void main() {
    float emergence = smoothstep(optical.z, optical.z + growthWidth, growth);
    float motion = elapsed * .47 + shape.w;
    vec3 offset = vec3(sin(motion), cos(motion * 1.39), cos(motion * .71));
    offset *= (optical.w < 0. ? drift : optical.w) * vec3(1., .57, .67) * (1. + audio.y * .22);
    #ifdef LENS_SPLATS
      // Device coordinates for anchors; isotropic units for the blur radii.
      vec2 projection = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
      vec4 center = vec4((splatCenter.xy + offset.xy) / projection, -1., 1.);
    #else
      vec4 center = modelViewMatrix * vec4(splatCenter + offset, 1.);
    #endif
    float depth = -center.z;
    float proximity = smoothstep(nearFade, 2.8 * nearFade, depth);
    float opacity = optical.x * visibility * emergence * proximity;
    float pulse = 1. + .04 * sin(elapsed * .9 + shape.w) + .045 * audio.x + .035 * audio.y;
    float turn = shape.z + (.05 + .05 * audio.z) * sin(motion * .81);
    float c = cos(turn), s = sin(turn);
    // Project both axes at the depth of the 3D splat center, then apply an EWA
    // low-pass screen-space filter so sub-pixel splats never alias into harsh pixels.
    vec2 rawAxes = shape.xy * pulse * mix(.76, 1., emergence);
    #ifdef LENS_SPLATS
      rawAxes /= max(projection.x, projection.y);
    #else
      rawAxes *= vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
    #endif
    float focalY = max(.001, projectionMatrix[1][1] * .5 * resolution.y);
    vec2 pxSigma = rawAxes * (focalY / max(.01, depth));
    // Dilate variance by a ~1.15px reconstruction kernel and conserve energy.
    vec2 filteredPx = sqrt(pxSigma * pxSigma + vec2(1.32));
    float energyKeep = (pxSigma.x * pxSigma.y) / max(.0001, filteredPx.x * filteredPx.y);
    opacity *= clamp(energyKeep, 0., 1.);
    vec2 worldAxes = filteredPx * (max(.01, depth) / focalY);
    vec2 ellipse = mat2(c, s, -s, c) * (position.xy * worldAxes);
    gl_Position = opacity < .002 ? vec4(2.,2.,2.,1.) :
      projectionMatrix * (center + vec4(ellipse,0.,0.));
    kernel = position.xy;
    light = vec4(tint * (1. + optical.y * (1. + .16 * audio.x + .14 * audio.y)), opacity);
  }
`

const fragmentShader = /* glsl */ `
  varying vec2 kernel;
  varying vec4 light;
  float dither(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  }
  void main() {
    float d2 = dot(kernel, kernel);
    if (d2 > 9.) discard;
    float edge = 1. - smoothstep(4.2, 9., d2);
    float alpha = exp(-.62 * d2) * edge * edge * light.a;
    if (alpha < .002) discard;
    // Output linear HDR directly into EffectComposer (OutputPass handles ACES + sRGB once).
    vec3 rgb = max(vec3(0.), light.rgb + dither(gl_FragCoord.xy) * .0025);
    gl_FragColor = vec4(rgb, alpha);
  }
`

/** One depth-tested atmosphere draw. It does not write depth, cast shadows or
 * participate in the solid AO/mirror passes. Attributes are allocated once. */
export class GaussianSplatLayer {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private readonly packed: Float32Array
  private readonly indices: number[] = []
  private readonly view = new Matrix4()
  private readonly lastAxis = new Vector3()
  private readonly axis = new Vector3()
  private readonly bounds: Sphere
  private readonly depths: Float32Array
  private active: number
  private lastSortedAt = -1
  private disposed = false
  private settled = false

  /** Freeze the order only after the camera has landed, never during a glide. */
  setSettled(locked: boolean) {
    if (this.settled === locked) return
    this.settled = locked
    this.lastSortedAt = -1
  }

  constructor(splats: readonly GaussianSplat[], options: SplatOptions = {}) {
    this.active = splats.length
    this.packed = new Float32Array(splats.length * 14)
    this.depths = new Float32Array(splats.length)
    const geometry = new InstancedBufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([
      -3, -3, 0, 3, -3, 0, 3, 3, 0, -3, 3, 0,
    ]), 3))
    geometry.setIndex([0, 1, 2, 0, 2, 3])
    const count = splats.length
    for (const [name, size] of [['splatCenter', 3], ['shape', 4], ['tint', 3], ['optical', 4]] as const) {
      geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(count * size), size)
        .setUsage(DynamicDrawUsage))
    }
    const material = new ShaderMaterial({
      name: 'Vinyl World / Elliptical Gaussians',
      transparent: true,
      defines: options.lens ? { LENS_SPLATS: 1 } : {},
      depthTest: !options.lens,
      depthWrite: false,
      toneMapped: true,
      vertexShader,
      fragmentShader,
      uniforms: {
        elapsed: { value: 0 },
        growth: { value: 0 },
        growthWidth: { value: MathUtils.clamp(options.growthWidth ?? .18, .04, 1) },
        visibility: { value: 0 },
        nearFade: { value: Math.max(.001, options.nearFade ?? .14) },
        drift: { value: options.drift ?? .011 },
        resolution: { value: new Vector2(1280, 720) },
        audio: { value: new Vector3() },
      },
    })
    this.mesh = new Mesh(geometry, material)
    this.mesh.name = material.name
    this.mesh.frustumCulled = !options.lens
    this.mesh.layers.set(ATMOSPHERE_LAYER)
    this.mesh.raycast = () => {} // Particles are optical detail, never interaction targets.
    this.mesh.renderOrder = options.renderOrder ?? 7
    const center = new Vector3(), points: Vector3[] = [], color = new Color()
    let support = 0, maxDrift = Math.abs(material.uniforms.drift.value)
    // A staggered 3-of-5 prefix retains all emitters and all angular bins at
    // balanced quality. No reallocations, randomness or growth-dependent churn.
    let dst = 0
    for (const pass of [0, 1]) {
      splats.forEach((v, i) => {
        if (Number((i * 3) % 5 >= 3) !== pass) return
        color.set(v.color)
        this.packed.set([
          v.x, v.y, v.z, Math.max(.0001, v.rx), Math.max(.0001, v.ry), v.roll, v.phase,
          color.r, color.g, color.b, MathUtils.clamp(v.opacity, 0, 1), Math.max(0, v.glow),
          MathUtils.clamp(v.emergeAt, 0, 1 - material.uniforms.growthWidth.value),
          v.drift == null ? -1 : Math.max(0, v.drift),
        ], dst++ * 14)
        points.push(center.clone().set(v.x, v.y, v.z))
        support = Math.max(support, v.rx, v.ry)
        maxDrift = Math.max(maxDrift, v.drift ?? 0)
      })
    }
    this.bounds = new Sphere().setFromPoints(points)
    this.bounds.radius += 3 * support * 1.18 + 2 * maxDrift
    geometry.boundingSphere = this.bounds
    this.writeOrder()
    this.mesh.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getDrawingBufferSize(material.uniforms.resolution.value)
      // Lens marks lie on one plane; a fixed frame needs just one final sort.
      if (options.lens || (this.settled && this.lastSortedAt >= 0)) return
      // Back-to-front Gaussian compositing. Translation does not change the
      // depth order; reorder on camera/island rotation, not on every draw.
      this.view.multiplyMatrices(camera.matrixWorldInverse, this.mesh.matrixWorld)
      const e = this.view.elements
      const dir = this.axis.set(e[2], e[6], e[10]).normalize()
      const time = material.uniforms.elapsed.value
      if (this.lastSortedAt >= 0 &&
          (time - this.lastSortedAt < .12 || this.lastAxis.dot(dir) > .9986)) return
      this.lastSortedAt = time
      this.lastAxis.copy(dir)
      for (let i = 0; i < this.active; i++) {
        const offset = 14 * i
        this.indices[i] = i
        this.depths[i] = dir.x * this.packed[offset] + dir.y * this.packed[offset + 1] +
          dir.z * this.packed[offset + 2]
      }
      this.indices.length = this.active
      this.indices.sort((a, b) => this.depths[a] - this.depths[b])
      this.writeOrder()
    }
  }

  private writeOrder() {
    const geometry = this.mesh.geometry
    const bindings = [
      [geometry.getAttribute('splatCenter'), 0, 3],
      [geometry.getAttribute('shape'), 3, 4],
      [geometry.getAttribute('tint'), 7, 3],
      [geometry.getAttribute('optical'), 10, 4],
    ] as const
    for (const [attribute, offset, width] of bindings) {
      for (let n = 0; n < this.active; n++) {
        const src = (this.indices[n] ?? n) * 14 + offset
        for (let k = 0; k < width; k++) attribute.array[n * width + k] = this.packed[src + k]
      }
      attribute.needsUpdate = true
    }
    geometry.instanceCount = this.active
  }

  setQuality(quality: Quality) {
    const total = this.depths.length
    const low = Math.floor(total / 5) * 3 + [0, 1, 1, 2, 2][total % 5]
    const next = quality === 'balanced' ? low : total
    if (next === this.active) return
    this.active = next
    this.indices.length = 0
    this.lastSortedAt = -1
    this.writeOrder()
  }

  update(elapsed: number, growth: number, audio: AudioFeatures, visibility = 1) {
    const uniforms = this.mesh.material.uniforms
    this.mesh.visible = !this.disposed && this.active > 0 && growth > .001 && visibility > .003
    uniforms.elapsed.value = elapsed
    uniforms.growth.value = growth
    uniforms.visibility.value = visibility
    uniforms.audio.value.set(audio.energy, audio.beat, audio.treble)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
