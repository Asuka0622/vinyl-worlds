import { Reflector, type ReflectorOptions } from 'three/addons/objects/Reflector.js'
import type { BufferGeometry, ShaderMaterial } from 'three'

let reflecting = false
export const ATMOSPHERE_LAYER = 2

export class PlanarMirror extends Reflector {
  declare material: ShaderMaterial

  constructor(geometry: BufferGeometry, options: ReflectorOptions, interval: number) {
    super(geometry, { multisample: 0, ...options })
    const reflect = this.onBeforeRender
    let frame = 0
    this.onBeforeRender = (...args) => {
      if (reflecting || args[1].overrideMaterial || frame++ % interval !== 0) return
      reflecting = true
      try {
        this.getReflectionCamera(args[2]).layers.disable(ATMOSPHERE_LAYER)
        reflect.call(this, ...args)
      } finally {
        reflecting = false
      }
    }
  }

}

export const mirrorVertex = /* glsl */ `
  uniform mat4 textureMatrix;
  varying vec4 vReflection;
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vReflection = textureMatrix * vec4(position, 1.0);
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
