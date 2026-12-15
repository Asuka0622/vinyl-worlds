import {
  CircleGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, InstancedBufferAttribute, LatheGeometry,
  InstancedMesh, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight,
  ShaderMaterial, Shape, SphereGeometry, TorusGeometry, Vector2, Vector4,
} from 'three'
import { exploreMoonAltitude, moonBearing } from '../engine/BackdropRig'
import { ATMOSPHERE_LAYER, mirrorVertex, PlanarMirror } from '../engine/PlanarMirror'
import { batchStatic, beveledBox, box, canvas, cylinder, disposeGroup, grow, physical, random, smooth, spring, standard, TAU, texture } from '../engine/geometry'
import { surfaceDetail } from '../engine/surfaceDetail'
import type { AudioFeatures } from '../types'
import { archedBridge, curvedRoof, lattice, warmPaper } from './architecture'
import { floorHeight, solidBox, walkableFloor } from './exploreNavigation'
import { waterSlopesGLSL } from './terrain'
import type { ExploreObstacle, ExploreSpot, WorldPlugin } from './WorldInterface'

const seaRadius = 1.29
const trackRadius = 1.113

function seaMirror() {
  const sea = new PlanarMirror(new CircleGeometry(seaRadius, 128), {
    textureWidth: 832, textureHeight: 480, clipBias: 0.001,
    shader: {
      name: 'Twilight shallows',
      vertexShader: mirrorVertex,
      uniforms: {
        tDiffuse: { value: null }, color: { value: null }, textureMatrix: { value: null },
        time: { value: 0 }, sound: { value: 0 }, growth: { value: 1 },
        train: { value: [new Vector2(), new Vector2(), new Vector2()] },
        headlamp: { value: new Vector4() }, lampPower: { value: 0 },
      },
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float time,sound,growth,lampPower;
        uniform vec2 train[3];
        uniform vec4 headlamp;
        varying vec2 vUv;
        varying vec4 vReflection;
        varying vec3 vWorld;
        ${waterSlopesGLSL}
        void main() {
          vec2 p=(vUv-0.5)*2.0;
          float r=length(p);
          vec2 slope = waterSlopes(p*1.31,time*0.84) * (1.0+0.55*sound);
          float reveal=0.5+0.32*p.x+0.17*p.y+0.06*sin(p.x*18.0+p.y*12.0);
          if (growth < reveal) discard;
          vec2 uv=vReflection.xy/vReflection.w;
          vec2 drift = slope*vec2(0.033,0.068);
          vec3 mirror=texture2D(tDiffuse,uv+drift).rgb*0.68;
          mirror+=texture2D(tDiffuse,uv+drift+vec2(0.003,0.010)).rgb*0.20;
          mirror+=texture2D(tDiffuse,uv-drift*0.45-vec2(0.003,0.006)).rgb*0.12;
          vec3 eye = normalize(cameraPosition-vWorld);
          float fresnel=pow(1.0-clamp(eye.y+slope.y*0.49,0.0,1.0),2.6);
          float silt=0.5+0.5*cos(p.x*4.4+p.y*3.3+0.76*sin(p.y*6.0-p.x*2.0));
          vec3 water=mix(vec3(0.015,0.045,0.061),vec3(0.028,0.076,0.091),silt)*(0.96-r*0.23);
          water+=mirror*(0.50+fresnel*0.57);
          float shimmer = 0.57 + 0.43*smoothstep(-0.050,0.070,slope.x*0.66-slope.y*0.54);
          vec3 amber=vec3(1.0,0.47,0.13);
          for(int i=0;i<3;i++){
            vec2 d=(p-train[i])*vec2(6.4,5.2);
            water+=amber*exp(-dot(d,d))*shimmer*0.070;
          }
          vec2 lamps=(p-vec2(-0.085,-0.19))*vec2(3.0,3.5);
          water+=vec3(0.65,0.26,0.074)*exp(-dot(lamps,lamps))*shimmer*0.14;
          vec2 fromLamp = p-headlamp.xy;
          float ahead = dot(fromLamp,headlamp.zw);
          float across = dot(fromLamp,vec2(-headlamp.w,headlamp.z)) + slope.x*0.14;
          float fan = 0.044+max(0.0,ahead)*0.24;
          float beam = smoothstep(-0.025,0.055,ahead)*(1.0-smoothstep(0.22,0.48,ahead));
          beam *= exp(-pow(abs(across)/fan,2.0)) * exp(-max(0.0,ahead)*1.82);
          water += vec3(1.12,0.58,0.20)*beam*shimmer*lampPower*0.32;
          float railBed = 1.0-smoothstep(0.048,0.105,abs(r-0.863));
          gl_FragColor=vec4(water,0.72+0.21*fresnel-railBed*0.18);
        }
      `,
    },
  }, 5)
  sea.rotation.x = -Math.PI / 2
  sea.position.y = 0.083
  sea.renderOrder = 2
  sea.material.transparent = true
  sea.material.depthWrite = false
  return sea
}

function submergedRails() {
  const bed = new Group()
  const teal = physical('#215061', 0.29, 0.33, 0.75)
  const base = new Mesh(new CylinderGeometry(1.285, 1.267, 0.048, 128), teal)
  base.position.y = 0.031
  base.receiveShadow = true
  bed.add(base)
  const sleeper = surfaceDetail(standard('#66544a', 0.82), 'wood', 0.78)
  const other = surfaceDetail(standard('#504541', 0.77, 0.04), 'wood', 0.69)
  const track = physical('#a8a49a', 0.36, 0.76, 0.43)
  const hardware = standard('#574741', 0.63, 0.44)
  for (let i = 0; i < 97; i++) {
    const a = i / 97 * TAU
    const tie = beveledBox(0.186, 0.016, 0.025, 0.0029, i % 5 ? sleeper : other, Math.cos(a) * trackRadius, 0.057, Math.sin(a) * trackRadius)
    tie.rotation.y = -a
    bed.add(tie)
    for (const offset of [-0.068, 0.068]) {
      const gauge = trackRadius + offset
      const plate = box(0.029, 0.0035, 0.021, hardware, Math.cos(a) * gauge, 0.066, Math.sin(a) * gauge)
      plate.rotation.y = -a
      bed.add(plate)
      for (const lip of [-0.011, 0.011]) {
        const bolt = cylinder(0.0025, 0.003, track, 0.068, 6)
        bolt.position.x = Math.cos(a) * (gauge + lip)
        bolt.position.z = Math.sin(a) * (gauge + lip)
        bed.add(bolt)
      }
    }
  }
  for (const radius of [1.046, 1.181]) {
    const section = [[-0.012, 0.065], [0.012, 0.065], [0.012, 0.068], [0.003, 0.069], [0.003, 0.075],
      [0.008, 0.076], [0.008, 0.080], [0.005, 0.082], [-0.005, 0.082], [-0.008, 0.080], [-0.008, 0.076],
      [-0.003, 0.075], [-0.003, 0.069], [-0.012, 0.068], [-0.012, 0.065]]
    const rail = new Mesh(new LatheGeometry(section.map(([x, y]) => new Vector2(radius + x, y)), 176), track)
    rail.receiveShadow = true
    bed.add(rail)
  }
  return batchStatic(bed)
}

function bathhouseSign() {
  const { el, ctx } = canvas(512, 256)
  ctx.scale(2, 2)
  ctx.fillStyle = '#562923'
  ctx.fillRect(0, 0, 256, 128)
  ctx.strokeStyle = '#d6a968'
  ctx.lineWidth = 5
  ctx.strokeRect(10, 10, 236, 108)
  ctx.strokeStyle = '#946045'
  ctx.lineWidth = 2
  ctx.strokeRect(16, 16, 224, 96)
  const gold = ctx.createLinearGradient(0, 35, 0, 100)
  gold.addColorStop(0, '#ffedb3')
  gold.addColorStop(0.52, '#f8d080')
  gold.addColorStop(1, '#bd7945')
  ctx.fillStyle = gold
  ctx.font = 'bold 76px "Yu Mincho", "MS Mincho", SimSun, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('油屋', 128, 69)
  const map = texture(el)
  const inscription = new MeshStandardMaterial({
    map, emissiveMap: map, emissive: '#e39d60', emissiveIntensity: 0.45, roughness: 0.60,
  })
  const prop = new Group()
  const brass = physical('#cb9a55', 0.40, 0.62, 0.30)
  prop.add(beveledBox(0.254, 0.127, 0.026, 0.005, brass, 0, 0.797, 0.393))
  const face = new Mesh(new PlaneGeometry(0.238, 0.111), inscription)
  face.position.set(0, 0.797, 0.407)
  prop.add(face)
  for (const x of [-0.102, 0.102]) {
    for (const y of [0.745, 0.849]) prop.add(beveledBox(0.011, 0.009, 0.006, 0.0015, brass, x, y, 0.406))
  }
  return prop
}

export function bathhouse(roofTint?: string, glow?: string) {
  const prop = new Group()
  const crimson = surfaceDetail(standard('#9a4136', 0.57, 0.14), 'wood', 0.55)
  const oxblood = surfaceDetail(standard('#59272b', 0.65, 0.12), 'wood', 0.63)
  const plaster = standard('#bea57b', 0.61)
  const timber = surfaceDetail(standard('#442721', 0.62), 'wood', 0.66)
  const brass = physical('#c89857', 0.46, 0.52, 0.35)
  const granite = surfaceDetail(standard('#68706a', 0.81, 0.05), 'stone', 0.81)
  const paper = warmPaper(glow ?? '#ffd18c', 773, 1.25)
  const eaves = warmPaper(glow ?? '#ffb15f', 851, 1.46, true)
  prop.add(box(1.06, 0.074, 0.79, granite, 0, 0.038, 0), box(0.98, 0.039, 0.766, timber, 0, 0.086, 0))
  const tiers = [
    { w: 0.88, d: 0.66, from: 0.10, height: 0.40, shift: 0, windows: 3 },
    { w: 0.75, d: 0.58, from: 0.48, height: 0.42, shift: -0.035, windows: 3 },
    { w: 0.59, d: 0.47, from: 0.885, height: 0.39, shift: -0.045, windows: 2 },
    { w: 0.41, d: 0.37, from: 1.254, height: 0.27, shift: -0.049, windows: 2 },
  ]
  for (const [index, tier] of tiers.entries()) {
    const { w, d, from, height, shift, windows } = tier
    prop.add(box(w, height, d, index ? crimson : oxblood, 0, from + height / 2, shift))
    prop.add(box(w + 0.054, 0.032, d + 0.050, timber, 0, from + 0.019, shift))
    prop.add(box(w + 0.070, 0.019, d + 0.062, brass, 0, from + height - 0.021, shift))
    prop.add(box(w + 0.106, 0.019, d + 0.074, oxblood, 0, from + height - 0.002, shift))
    for (const sign of [-1, 1]) {
      const faceZ = shift + sign * (d * 0.5 + 0.009)
      for (let j = 0; j < windows; j++) {
        const x = ((j + 0.5) / windows - 0.5) * w * 0.91
        const window = lattice(w * (windows === 2 ? 0.368 : 0.258), height * 0.57, [4, index === 0 ? 4 : 3], paper, timber, 'carved')
        window.position.set(x, from + height * 0.52, faceZ)
        window.rotation.y = sign < 0 ? Math.PI : 0
        prop.add(window)
        prop.add(box(w / windows * 0.82, 0.019, 0.035, plaster, x, from + height * 0.21, faceZ))
      }
      const faceX = sign * (w * 0.5 + 0.006)
      const n = index > 1 ? 1 : 2
      for (let j = 0; j < n; j++) {
        const window = lattice(d / n * 0.76, height * 0.53, [4, 3], paper, timber)
        window.position.set(faceX, from + height * 0.53, shift + d * ((j + 0.5) / n - 0.5))
        window.rotation.y = sign * Math.PI / 2
        prop.add(window)
      }
      for (const x of [-w * 0.493, w * 0.493]) {
        prop.add(box(0.035, height + 0.018, 0.036, crimson, x, from + height * 0.51, faceZ))
        prop.add(box(0.047, 0.023, 0.046, brass, x, from + height * 0.83, faceZ))
      }
    }
    const z = shift + d * 0.5 + 0.05
    prop.add(beveledBox(w + 0.143, 0.030, 0.134, 0.003, timber, 0, from + 0.034, z))
    prop.add(beveledBox(w + 0.146, 0.015, 0.018, 0.003, crimson, 0, from + 0.138, z + 0.061))
    prop.add(box(w + 0.141, 0.006, 0.014, brass, 0, from + 0.080, z + 0.061))
    for (let i = 0; i < 12; i++) {
      const x = (i / 11 - 0.5) * (w + 0.132)
      const major = i === 0 || i === 11 || i % 3 === 0
      prop.add(box(major ? 0.017 : 0.007, 0.091, 0.016, major ? crimson : oxblood, x, from + 0.090, z + 0.060))
      if (major) prop.add(beveledBox(0.023, 0.008, 0.024, 0.002, brass, x, from + 0.149, z + 0.061))
    }
    for (const side of [-1, 1]) {
      const x = side * (w + 0.132) / 2
      prop.add(beveledBox(0.017, 0.014, 0.113, 0.002, crimson, x, from + 0.138, z + 0.003))
      for (const offset of [-0.047, -0.007, 0.025]) prop.add(box(0.013, 0.083, 0.008, oxblood, x, from + 0.092, z + offset))
      const lampX = side * w * 0.39
      const lampY = from + height - 0.067
      const lampZ = shift + d * 0.5 + 0.074
      const lamp = new Mesh(new SphereGeometry(0.023, 14, 10), eaves)
      lamp.position.set(lampX, lampY, lampZ)
      lamp.scale.set(0.87, 1.27, 0.87)
      prop.add(lamp, box(0.004, 0.044, 0.005, timber, lampX, lampY + 0.045, lampZ))
      for (const y of [-0.025, 0.025]) {
        const cap = cylinder(0.014, 0.005, brass, lampY + y, 12)
        cap.position.x = lampX
        cap.position.z = lampZ
        prop.add(cap)
      }
      prop.add(box(0.006, 0.019, 0.005, oxblood, lampX, lampY - 0.034, lampZ))
    }
  }
  prop.add(bathhouseSign())
  // Off-center service wing and twin flues sit behind the red public frontage.
  prop.add(
    box(0.35, 0.065, 0.53, granite, -0.48, 0.045, -0.114),
    box(0.33, 0.32, 0.49, crimson, -0.48, 0.234, -0.114),
    box(0.36, 0.032, 0.52, timber, -0.48, 0.381, -0.114),
    box(0.013, 0.25, 0.022, brass, -0.645, 0.24, 0.105),
    box(0.093, 0.31, 0.091, oxblood, -0.405, 0.488, -0.272),
    box(0.104, 0.023, 0.104, brass, -0.405, 0.648, -0.272),
    box(0.066, 0.27, 0.078, oxblood, -0.565, 0.467, -0.258),
    box(0.085, 0.018, 0.092, brass, -0.565, 0.602, -0.258),
  )
  const annexWindow = lattice(0.217, 0.155, [4, 3], paper, timber)
  annexWindow.position.set(-0.489, 0.254, 0.135)
  prop.add(annexWindow)
  const steps = Array.from({ length: 3 }, (_, i) => ({ w: 0.38 + i * 0.035, y: 0.087 - i * 0.019, z: 0.401 + i * 0.052 }))
  for (const [i, step] of steps.entries()) prop.add(beveledBox(step.w, 0.022, 0.066, 0.003, i % 2 ? crimson : granite, 0, step.y, step.z))
  const building = walkableFloor(batchStatic(prop), (x, z) => {
    for (const step of steps) if (Math.abs(x) <= step.w / 2 && Math.abs(z - step.z) <= 0.033) return step.y + 0.011
    if (Math.abs(x) < 0.49 && Math.abs(z) < 0.383) return 0.1055
    if (Math.abs(x) < 0.53 && Math.abs(z) < 0.395) return 0.075
    return undefined
  })
  const annexRoof = curvedRoof(0.43, 0.63, 0.132, 0.389, roofTint ?? '#3e635c', true)
  annexRoof.position.set(-0.50, 0, -0.11)
  building.add(annexRoof)
  for (const [width, depth, peak, from, z] of [
    [1.10, 0.88, 0.125, 0.471, 0.02], [0.92, 0.74, 0.115, 0.872, -0.034],
    [0.78, 0.64, 0.115, 1.259, -0.043], [0.67, 0.56, 0.205, 1.502, -0.050],
  ]) {
    const roof = curvedRoof(width, depth, peak, from, roofTint ?? '#41736a', true)
    roof.position.z = z
    building.add(roof)
  }
  const light = new PointLight(glow ?? '#ffb55c', 0.48, 1.60, 2)
  light.position.set(0.030, 0.31, 0.49)
  building.add(light)
  return { building, light, paper, eaves }
}

export function trainCar(lead: boolean) {
  const prop = new Group()
  const red = physical('#9e3334', 0.44, 0.19, 0.69)
  const cream = standard('#dabf98', 0.54, 0.14)
  const roof = physical('#3d343d', 0.52, 0.23, 0.51)
  const steel = standard('#292f35', 0.52, 0.51)
  const brass = physical('#c79b61', 0.43, 0.61, 0.37)
  const light = warmPaper('#ffcf83', 614, 1.9)
  const cabinWood = surfaceDetail(standard('#ad6342', 0.65), 'wood', 0.58)
  cabinWood.emissive.set('#6d391d')
  cabinWood.emissiveIntensity = 0.20
  const upholstery = surfaceDetail(standard('#57685a', 0.84), 'washi', 0.27)
  const length = 0.386
  prop.add(
    box(0.18, 0.038, length + 0.014, steel, 0, 0.038, 0),
    beveledBox(0.187, 0.062, length, 0.0038, red, 0, 0.084, 0),
    box(0.174, 0.009, length - 0.014, cabinWood, 0, 0.117, 0),
    box(0.193, 0.006, length, brass, 0, 0.111, 0),
    box(0.165, 0.005, length - 0.028, cabinWood, 0, 0.182, 0),
    box(0.045, 0.004, length - 0.092, light, 0, 0.179, 0),
  )
  const arch = new Shape()
  arch.moveTo(-0.100, 0)
  arch.quadraticCurveTo(-0.082, 0.033, 0, 0.035)
  arch.quadraticCurveTo(0.082, 0.033, 0.100, 0)
  arch.lineTo(0.096, -0.008)
  arch.lineTo(-0.096, -0.008)
  arch.closePath()
  const roofLength = length + 0.018
  const top = new Mesh(new ExtrudeGeometry(arch, { depth: roofLength, bevelThickness: 0.0045,
    bevelSize: 0.0035, bevelSegments: 2, curveSegments: 10 }), roof)
  top.position.set(0, 0.178, -roofLength / 2)
  top.castShadow = top.receiveShadow = true
  prop.add(top)
  for (const x of [-0.094, 0.094]) {
    prop.add(beveledBox(0.014, 0.011, length, 0.002, cream, x, 0.121, 0),
      beveledBox(0.014, 0.013, length, 0.002, cream, x, 0.174, 0))
    for (const z of [-0.175, -0.096, -0.032, 0.032, 0.096, 0.175]) {
      prop.add(beveledBox(0.014, 0.057, Math.abs(z) > 0.15 ? 0.034 : 0.009, 0.0016, cream, x, 0.148, z))
    }
    for (let i = 0; i < 5; i++) {
      const z = (i - 2) * 0.064
      prop.add(box(0.006, 0.049, 0.0038, brass, x * 1.075, 0.148, z),
        box(0.005, 0.0034, 0.052, brass, x * 1.06, 0.126, z), box(0.005, 0.0034, 0.052, brass, x * 1.06, 0.168, z))
    }
    for (const z of [-0.120, 0.120]) {
      const wheel = new Mesh(new CylinderGeometry(0.023, 0.023, 0.013, 13), steel)
      wheel.position.set(x * 0.79, 0.015, z)
      wheel.rotation.z = Math.PI / 2
      prop.add(wheel)
    }
  }
  for (const x of [-0.052, 0.052]) {
    for (const z of [-0.123, -0.044, 0.044, 0.123]) {
      const back = z + Math.sign(z) * 0.014
      prop.add(beveledBox(0.050, 0.011, 0.037, 0.0027, cabinWood, x, 0.135, z),
        beveledBox(0.049, 0.006, 0.031, 0.0023, upholstery, x, 0.142, z),
        beveledBox(0.050, 0.028, 0.008, 0.0022, cabinWood, x, 0.150, back),
        box(0.008, 0.019, 0.023, cabinWood, x - 0.013, 0.125, z), box(0.008, 0.019, 0.023, cabinWood, x + 0.013, 0.125, z))
    }
  }
  for (const z of [-length * 0.51, length * 0.51]) {
    prop.add(box(0.187, 0.018, 0.014, red, 0, 0.118, z), box(0.166, 0.014, 0.014, red, 0, 0.174, z),
      box(0.009, 0.055, 0.014, brass, 0, 0.151, z))
    for (const x of [-0.031, 0.031]) {
      prop.add(box(0.032, 0.055, 0.014, red, x * 2.43, 0.151, z))
    }
    prop.add(box(0.082, 0.018, 0.043, steel, 0, 0.043, z * 1.10))
  }
  if (lead) {
    const headlight = warmPaper('#ffd084', 226, 3.2)
    prop.add(box(0.120, 0.013, 0.022, brass, 0, 0.079, length * 0.53))
    for (const x of [-0.055, 0.055]) {
      const headlamp = new Mesh(new SphereGeometry(0.017, 14, 9), headlight)
      headlamp.position.set(x, 0.105, length * 0.553)
      headlamp.scale.z = 0.55
      prop.add(headlamp)
    }
  }
  // Recessed enamel panels and brass mouldings inside the existing moving hull.
  for (const side of [-1, 1]) {
    for (let bay = -2; bay <= 2; bay++) {
      const z = bay * 0.064
      prop.add(box(0.003, 0.035, 0.056, brass, side * 0.094, 0.082, z),
        box(0.003, 0.031, 0.052, red, side * 0.096, 0.082, z))
    }
    for (const z of [-0.176, 0.176]) {
      prop.add(box(0.004, 0.088, 0.005, brass, side * 0.102, 0.111, z))
      for (const y of [0.069, 0.153]) prop.add(box(0.010, 0.005, 0.005, brass, side * 0.098, y, z))
    }
    // Overhead luggage rail and hanging leather straps seen through the windows.
    prop.add(box(0.003, 0.003, 0.298, brass, side * 0.033, 0.172, 0))
    for (const z of [-0.143, 0.143]) prop.add(box(0.003, 0.012, 0.003, brass, side * 0.033, 0.177, z))
    for (const z of [-0.111, 0, 0.111]) {
      const loop = new Mesh(new TorusGeometry(0.0055, 0.0012, 4, 12), cream)
      loop.castShadow = loop.receiveShadow = true
      loop.position.set(side * 0.033, 0.156, z)
      loop.rotation.y = Math.PI / 2
      prop.add(loop, box(0.002, 0.011, 0.003, cabinWood, side * 0.033, 0.167, z))
    }
  }
  const carriage = batchStatic(prop)
  const cabinLight = new PointLight('#ffcf89', 0.006, 0.23, 2)
  cabinLight.position.y = 0.160
  carriage.add(cabinLight)
  return carriage
}

function bridgeApproach() {
  const bridge = archedBridge('vermilion', 0.455, 0.232)
  const stone = standard('#61645e', 0.76)
  for (const x of [-0.212, 0.212]) {
    for (const z of [-0.098, 0.098]) bridge.add(box(0.049, 0.084, 0.054, stone, x, -0.012, z))
  }
  return bridge
}

export function spiritLantern(color: string) {
  const lantern = new Group()
  const paper = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.22, roughness: 0.78 })
  const frame = standard('#775c49', 0.53, 0.30)
  const light = new Mesh(new SphereGeometry(0.043, 16, 12), paper)
  light.scale.set(0.88, 1.29, 0.78)
  lantern.add(light, cylinder(0.025, 0.009, frame, -0.045, 14), cylinder(0.023, 0.007, frame, 0.045, 14))
  const ring = new Mesh(new TorusGeometry(0.029, 0.002, 6, 16), frame)
  ring.scale.y = 1.57
  lantern.add(ring)
  return batchStatic(lantern)
}

function steam() {
  const geometry = new PlaneGeometry(1, 1)
  const rng = random(913)
  const count = 44
  const phases = Float32Array.from({ length: count }, rng)
  geometry.setAttribute('seed', new InstancedBufferAttribute(phases, 1))
  const plume = new InstancedMesh(geometry, new ShaderMaterial({
    transparent: true, side: DoubleSide, depthWrite: false,
    uniforms: { time: { value: 0 }, energy: { value: 0 }, growth: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float seed;
      uniform float time,energy,growth;
      varying vec2 vUv;
      varying float fade;
      void main() {
        float t=fract(time*(0.21+seed*0.047)+seed*9.0);
        float stack=step(0.51,seed);
        vec3 p=vec3(mix(-0.61,0.24,stack),mix(0.69,1.42,stack),-0.30);
        p.y+=t*0.82;
        p.x+=t*0.23+sin(t*6.5+time+seed*3.0)*0.08*t;
        p.z+=sin(t*6.72+seed*3.4)*0.11*t;
        vec4 view=modelViewMatrix*vec4(p,1.0);
        view.xy+=position.xy*(0.13+t*0.43)*vec2(1.08,0.84);
        gl_Position=projectionMatrix*view;
        vUv=uv;
        fade=sin(t*3.14159)*(1.0-t)*growth*(1.0+energy*0.28);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float fade;
      void main() {
        vec2 p=(vUv-0.5)*2.0;
        float curl=sin(p.x*7.0+p.y*2.0)*sin(p.y*9.0)*0.56+0.7;
        float density=exp(-dot(p,p)*5.9)*(1.0-smoothstep(0.61,1.0,length(p)))*curl;
        gl_FragColor=vec4(0.63,0.54,0.49,density*fade*0.115);
      }
    `,
  }), count)
  plume.frustumCulled = false
  plume.renderOrder = 6
  plume.layers.set(ATMOSPHERE_LAYER)
  return plume
}

export class SeaTrainWorld implements WorldPlugin {
  private readonly causeway = new Group()
  setBoundless(enabled:boolean) { this.causeway.visible=enabled }
  private readonly root = new Group()
  private readonly surface = seaMirror()
  private readonly tracks = submergedRails()
  private readonly inn = bathhouse()
  private readonly crossing = bridgeApproach()
  private readonly cars = [trainCar(true), trainCar(false), trainCar(false)]
  private surge=0
  private phase=0
  private readonly spirits = Array.from({ length: 15 }, (_, i) => spiritLantern(['#f6b781', '#ffe2aa', '#8bbfba', '#efa5a0'][i % 4]))
  private readonly plume = steam()
  private readonly obstacles: ExploreObstacle[] = []
  private readonly spots: readonly ExploreSpot[] = [
    { id: 'trackside', label: '轨畔观车', position: [0.432, 0.139, 0.826], lookAt: [0.387, 0.181, 1.090] },
    { id: 'bathhouse-bridge', label: '油屋红桥', position: [-0.067, 0.165, 0.620], lookAt: [-0.073, 0.948, -0.037] },
    { id: 'mirror-sea', label: '浅海镜面', position: [0.697, 0.094, 0.671], lookAt: [-0.156, 0.466, -0.119] },
    { id: 'moon-horizon', label: '望月海天', position: [0.277, 0.193, -0.921], lookAt: [-0.590, 0.590, -4.200] },
  ]

  build(group: Group) {
    this.root.name = 'Sea Train and bathhouse'
    const rails=new Group(), steel=physical('#b6a28d',.25,.72,.52), timber=standard('#443c42')
    for(const side of [-1,1]) rails.add(box(.012,.014,24,steel,side*.065,.061,-12))
    for(let index=0;index<200;index++) rails.add(box(.19,.013,.034,timber,0,.052,-index*.12))
    this.causeway.add(batchStatic(rails))
    this.causeway.position.set(trackRadius,0,0)
    this.root.add(this.causeway)
    this.inn.building.position.set(-0.075, 0.052, -0.157)
    this.inn.building.rotation.y = -0.12
    this.crossing.position.set(-0.068, 0.093, 0.598)
    this.crossing.rotation.y = -Math.PI / 2 + 0.11
    this.obstacles.push(solidBox(this.inn.building, 0.44, 0.33), solidBox(this.inn.building, 0.169, 0.247, -0.48, -0.114))
    this.root.add(this.tracks, this.surface, this.inn.building, this.crossing, this.plume, ...this.cars, ...this.spirits)
    tagInteractive(this.surface,'water')
    this.cars.forEach(car=>tagInteractive(car,'train',()=>{this.surge=1.4}))
    this.spirits.forEach(light=>tagInteractive(light,'lantern'))
    groundProp(this.inn.building,'building',.62)
    groundProp(this.crossing,'building',-.14)
    group.add(this.root)
  }

  getSurfaceHeight(x: number, z: number) {
    return Math.max(this.surface.position.y, floorHeight(this.crossing, x, z), floorHeight(this.inn.building, x, z))
  }

  getExploreSpots() {
    // The sky is fixed to the stage while the railway rotates with the record.
    const moon = this.spots[3]
    this.root.updateWorldMatrix(true, false)
    const basis = this.root.matrixWorld.elements
    const east = Math.sin(moonBearing)
    const north = -Math.cos(moonBearing)
    const x = east * basis[0] + north * basis[2]
    const z = east * basis[8] + north * basis[10]
    moon.position[0] = x * 0.958
    moon.position[2] = z * 0.958
    moon.lookAt[0] = moon.position[0] + x * 3.5
    moon.lookAt[1] = this.surface.position.y + moon.position[1] + 3.5 * Math.tan(Math.asin(exploreMoonAltitude))
    moon.lookAt[2] = moon.position[2] + z * 3.5
    return this.spots
  }
  getExploreObstacles() { return this.obstacles }
  getWalkRadius() { return seaRadius - 0.034 }

  update(_dt: number, time: number, growth: number, audio: AudioFeatures) {
    const tide = smooth(0.06, 0.43, growth)
    this.tracks.visible = tide > 0.05
    this.tracks.scale.y = Math.max(0.001, tide)
    this.tracks.scale.x = this.tracks.scale.z = Math.max(0.001, 0.80 + tide * 0.20)
    this.surface.visible = tide > 0.02
    this.surface.position.y = 0.083 * tide
    const water = this.surface.material.uniforms
    water.time.value = time
    water.sound.value = audio.energy
    water.growth.value = tide
    grow(this.inn.building, spring(0.36, 0.95, growth))
    grow(this.crossing, spring(0.50, 0.92, growth))
    this.inn.light.intensity = smooth(0.48, 0.97, growth) * (0.45 + audio.bass * 0.38 + Math.sin(time * 4.1) * 0.035)
    this.inn.paper.emissiveIntensity = 1.25 + audio.energy * 0.37
    this.inn.eaves.emissiveIntensity = 1.46 + 0.12 * Math.sin(time * 2.9)
    this.phase+=this.surge*_dt
    this.surge=Math.max(0,this.surge-_dt)
    this.cars.forEach((car, i) => {
      const a = time * 0.47 + this.phase + 0.89 - i * 0.384
      const cosine = Math.cos(a)
      const sine = Math.sin(a)
      const x = trackRadius * cosine
      const z = trackRadius * sine
      car.position.set(x, 0.066, z)
      car.rotation.y = -a
      const arrival = spring(0.59 + i * 0.025, 0.91 + i * 0.036, growth)
      grow(car, arrival)
      this.obstacles[2 + i] = car.visible ? solidBox(car, 0.104 * car.scale.x, 0.204 * car.scale.z)
        : { shape: 'circle', x: 9, z: 9, radius: 0 }
      const highlight = water.train.value[i] as Vector2
      highlight.set(car.visible ? x / seaRadius : 8, car.visible ? -z / seaRadius : 8)
      if (i === 0) {
        const nose = 0.209 * car.scale.z
        water.headlamp.value.set((x - sine * nose) / seaRadius, -(z + cosine * nose) / seaRadius, -sine, -cosine)
        water.lampPower.value = smooth(0.16, 0.88, arrival) * (0.93 + audio.mid * 0.10)
      }
    })
    this.spirits.forEach((spirit, i) => {
      const a = 2.396 * i + time * (0.19 + i * 0.006)
      const radius = 0.65 + (i % 5) * 0.176
      spirit.position.set(Math.cos(a) * radius, 1.12 + (i % 7) * 0.161 + Math.sin(time * 0.7 + i * 3.1) * 0.09, Math.sin(a) * radius * 0.78 - 0.24)
      spirit.rotation.y = a * 1.6
      grow(spirit, smooth(0.68 + (i % 5) * 0.033, 1, growth) * (0.40 + (i % 4) * 0.18 + audio.treble * 0.19))
    })
    this.plume.material.uniforms.time.value = time
    this.plume.material.uniforms.energy.value = audio.energy
    this.plume.material.uniforms.growth.value = smooth(0.68, 1, growth)
  }

  dispose() {
    this.root.removeFromParent()
    this.surface.dispose()
    disposeGroup(this.root)
  }
}
import { groundProp, tagInteractive } from '../engine/WorldInteraction'
