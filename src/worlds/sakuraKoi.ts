import { Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, Object3D, SphereGeometry, Vector2 } from 'three'
import { meshBatch, paintVertices, smooth, surface, TAU } from '../engine/geometry'
import type { Stream } from './terrain'

function fishMesh(golden: boolean, count: number, time: { value: number }) {
  const body = surface(20, 24, (u, v) => {
    const angle = u * TAU
    const breadth = 0.0023 + 0.0124 * Math.sin(v * Math.PI) ** 0.75 * (1.25 - v * 0.65)
    return [Math.sin(angle) * breadth, Math.cos(angle) * breadth * 0.60, 0.043 - v * 0.078]
  })
  const fin = new Color(golden ? '#d8a334' : '#f4ab89')
  const pale = new Color(golden ? '#f4cc58' : '#fff2cd')
  const patch = new Color(golden ? '#e9922a' : '#df522d')
  const shade = new Color()
  paintVertices(body, (x, y, z) => {
    const pattern = Math.cos(z * 192 + x * 98) + 0.40 * Math.sin(z * 391 - x * 76) + y * 44
    const scales = Math.sin(z * 870 + y * 98) * Math.cos(x * 940 + y * 630)
    return shade.copy(pale).lerp(patch, smooth(0.05, 0.56, pattern) * (golden ? 0.61 : 0.96))
      .multiplyScalar(0.86 + y * 8 + scales * 0.055)
  })
  const pieces = [body]
  for (const side of [-1, 1]) {
    const tail = surface(5, 7, (u, v) => [side * (0.001 + 0.017 * v) * (0.40 + u * 0.60),
      Math.sin(v * Math.PI) * 0.0025, -0.032 - (0.026 - u * 0.012) * v])
    const pectoral = surface(5, 6, (u, v) => [side * (0.007 + v * (0.010 + u * 0.009)),
      -0.003 - v * (0.001 + u * 0.003), 0.017 - u * 0.017 - v * 0.023])
    const eye = new SphereGeometry(0.0025, 8, 5).translate(side * 0.008, 0.0034, 0.030)
    pieces.push(paintVertices(tail, (x, _y, z) => shade.copy(fin).lerp(pale, 0.24 + Math.sin(x * 630 - z * 239) * 0.19)),
      paintVertices(pectoral, (x) => shade.copy(fin).lerp(pale, 0.47 + Math.sin(x * 714) * 0.20)),
      paintVertices(eye, () => shade.set('#271f20')))
  }
  const dorsal = surface(7, 3, (u, v) => [v * 0.0018, 0.0075 + Math.sin(u * Math.PI) * v * 0.0042, 0.010 - u * 0.036])
  pieces.push(paintVertices(dorsal, () => fin))
  const material = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.46,
    emissive: golden ? '#a86818' : '#b84d25', emissiveIntensity: 0.18 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uKoiTime = time
    shader.vertexShader = 'uniform float uKoiTime; attribute float swimPhase;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        float flex = clamp(0.39 - position.z * 14.0, 0.03, 1.0);
        float cycle = uKoiTime * 7.1 + swimPhase + position.z * 68.0;
        transformed.x += sin(cycle) * flex * flex * 0.012;
        transformed.y += cos(cycle) * flex * 0.0015;
      `)
  }
  const { geometry } = meshBatch(pieces, material, false)
  geometry.setAttribute('swimPhase', new InstancedBufferAttribute(Float32Array.from({ length: count }, (_, i) => i * 2.3 + Number(golden)), 1))
  const koi = new InstancedMesh(geometry, material, count)
  koi.instanceMatrix.setUsage(DynamicDrawUsage)
  koi.frustumCulled = false
  koi.receiveShadow = true
  return koi
}

export class KoiSchool {
  openWater=false
  private readonly time = { value: 0 }
  readonly shoal = [fishMesh(false, 4, this.time), fishMesh(true, 2, this.time)]
  private readonly fish = new Object3D()
  private readonly current = new Vector2()
  private readonly forward = new Vector2()

  constructor(private readonly stream: Stream) {}

  private impulse=new Vector2()
  private start=-10
  scatter(x:number,z:number) { this.impulse.set(x,z); this.start=this.time.value }

  private point(angle: number, index: number, result: Vector2) {
    if(this.openWater && index%2) {
      const radius=1.47+.065*index+.13*Math.sin(angle*3+index)
      return result.set(radius*Math.cos(angle),radius*Math.sin(angle))
    }
    const z = (0.76 + index * 0.025) * Math.sin(angle)
    const corridor = Math.cos(angle) * (0.24 + index * 0.02) + 0.12 * Math.sin(2 * angle + index)
    return result.set(this.stream.center(z) + this.stream.width(z) * corridor, z)
  }

  update(elapsed: number, growth: number) {
    this.time.value = elapsed
    let index = 0
    for (const group of this.shoal) {
      group.visible = growth > 0.48
      for (let i = 0; i < group.count; i++, index++) {
        const angle = elapsed * (0.18 + index * 0.013) + index / 6 * TAU
        this.point(angle, index, this.current)
        this.point(angle + 0.013, index, this.forward)
        const age=elapsed-this.start
        if(age>=0 && age<1.6){
          const delta=this.current.clone().sub(this.impulse)
          const distance=delta.length()
          delta.normalize().multiplyScalar(age*Math.exp(-3*age-2*distance)*1.6)
          this.current.add(delta)
          const center=this.stream.center(this.current.y), width=this.stream.width(this.current.y)*.65
          if(!this.openWater || !(index%2)) this.current.x=Math.max(center-width,Math.min(center+width,this.current.x))
          this.forward.addScaledVector(delta,age<.35?1.4:.8)
        }
        this.fish.position.set(this.current.x, 0.050 + 0.002 * Math.sin(elapsed * 2.5 + index), this.current.y)
        this.fish.rotation.set(0, Math.atan2(this.forward.x - this.current.x, this.forward.y - this.current.y),
          Math.sin(elapsed * 4.4 + index) * 0.11)
        this.fish.scale.setScalar((0.81 + index % 3 * 0.095) * smooth(0.48, 0.71, growth))
        this.fish.updateMatrix()
        group.setMatrixAt(i, this.fish.matrix)
      }
      group.instanceMatrix.needsUpdate = true
    }
  }
}
