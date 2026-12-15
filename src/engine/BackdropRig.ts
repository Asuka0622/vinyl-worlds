import {
  BackSide, BoxGeometry, Color, DoubleSide, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, MathUtils, Mesh, MeshBasicMaterial,
  Object3D, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3, Vector4,
} from 'three'
import type { AudioFeatures, SkyTheme } from '../types'
import { petalGeometry } from './floralGeometry'
import { canvas, physical, random, repeating, TAU, texture } from './geometry'
import { ATMOSPHERE_LAYER, PlanarMirror } from './PlanarMirror'
import { GaussianSplatLayer } from './GaussianSplatLayer'
import { createBackdropSplats } from './gaussianBackdrop'
import type { RenderQuality } from './SceneApp'

export const moonBearing = 0.334
const exploreSkyOffset = -0.035
export const exploreMoonAltitude = 0.144 - exploreSkyOffset

const skyVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const skyFragment = /* glsl */ `
  varying vec3 vWorld;
  uniform vec3 uZenith, uMiddle, uHorizon, uMountain, uLake, uMoon;
  uniform vec4 uAir;
  uniform vec3 uSkyEffects;
  uniform float uTime;
  uniform float uExplore;
  uniform sampler2D uBranches;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
      mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    return noise(p)*0.53 + noise(p*2.13)*0.27 + noise(p*4.33)*0.14 + noise(p*8.61)*0.06;
  }
  // Only the integer cell indices wrap. Interpolation and its slope agree on both sides.
  float ringNoise(float turn, float y, float cells) {
    vec2 p = vec2(turn*cells, y);
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0*f);
    float a = mod(i.x, cells), b = mod(i.x+1.0, cells);
    return mix(mix(hash(vec2(a,i.y)), hash(vec2(b,i.y)), f.x),
      mix(hash(vec2(a,i.y+1.0)), hash(vec2(b,i.y+1.0)), f.x), f.y);
  }
  float cloudNoise(float turn, float y, float cells) {
    return ringNoise(turn,y,cells)*0.53 + ringNoise(turn,y*2.13,floor(cells*2.13))*0.27
      + ringNoise(turn,y*4.33,floor(cells*4.33))*0.14 + ringNoise(turn,y*8.61,floor(cells*8.61))*0.06;
  }
  float ridge(float turn, float cells, float seed) {
    return (ringNoise(turn,seed,cells)*0.75 + ringNoise(turn,seed*2.13,floor(cells*2.13))*0.25)*0.032
      + 0.004*sin(turn*43.982297+seed);
  }
  void main() {
    vec3 dir = normalize(vWorld-cameraPosition);
    float az = atan(dir.x, -dir.z);
    float turn = az / 6.28318530718;
    vec2 bearing = vec2(cos(az), sin(az));
    float el = dir.y + mix(0.294,${exploreSkyOffset},uExplore);
    float air = uAir.x;
    float t = uTime;

    vec3 sky = mix(uHorizon, uMiddle, smoothstep(-0.01,0.086,el));
    sky = mix(sky, uZenith, smoothstep(0.030,0.230,el));
    vec2 sunAngle = (bearing-vec2(cos(0.29),sin(0.29)))*1.96;
    float glowHeight = (el-0.007)*30.0;
    float bestLight = exp(-dot(sunAngle,sunAngle));
    sky += uHorizon*0.28*bestLight*exp(-glowHeight*glowHeight);
    float cloud = cloudNoise(turn+el*0.063+t*0.00010,el*41.0+9.0,40.0);
    float grainClouds = cloudNoise(turn+t*0.000021,el*91.0,94.0);
    float cloudMask = smoothstep(0.50,0.76,cloud + (grainClouds-0.5)*0.17);
    sky *= 1.0 - cloudMask * (0.26 + 0.15*air);
    sky += uHorizon * smoothstep(0.45,0.7,cloud) * exp(-abs(el-0.044)*15.0) * (0.105+0.13*uAir.y);

    const float starCells = 1484.0;
    vec2 grid = vec2(turn*starCells, el*300.0);
    vec2 cell = floor(grid);
    cell.x = mod(cell.x,starCells);
    float star = hash(cell + 43.0);
    vec2 spot = fract(grid)-vec2(0.32+0.34*hash(cell),0.4+0.18*hash(cell-19.0));
    float starShape = (1.0-smoothstep(0.15,0.30,length(spot))) * exp(-dot(spot,spot)*99.0);
    sky += vec3(0.83,0.75,0.67)*starShape * step(0.978,star)
      * smoothstep(0.021,0.142,el) * uAir.y * (0.4+0.55*sin(star*125.0+t*0.8));

    vec2 moonDelta = bearing-vec2(cos(${moonBearing}),sin(${moonBearing}));
    vec2 md = vec2(sin(az-${moonBearing})*0.96,el-0.144);
    float moonDist = length(vec3(moonDelta*0.96,md.y));
    float moonRadius = uAir.w;
    float moonDisc = 1.0 - smoothstep(moonRadius*0.83,moonRadius*1.14,moonDist);
    float mare = fbm(md*235.0+5.0) * 0.42 + noise(md*505.0+3.0)*0.06;
    sky += uMoon * (exp(-moonDist*42.0)*0.19 + exp(-moonDist*124.0)*0.31) * (1.05 + air*0.45);
    sky = mix(sky,uMoon * (0.95-mare) ,moonDisc * (0.89-air*0.33));

    if (uSkyEffects.x > 0.001) {
      float curtain = 0.113 + ringNoise(turn+t*0.0003,3.7,13.0)*0.076;
      float fold = ringNoise(turn+el*0.16,el*12.0,112.0);
      float veil = exp(-abs(el-curtain)*23.0)*smoothstep(0.22,0.77,fold)*smoothstep(0.06,0.13,el);
      sky += mix(vec3(0.07,0.43,0.34),vec3(0.25,0.15,0.53),smoothstep(0.12,0.24,el))*veil*uSkyEffects.x;
    }
    float ocean = uSkyEffects.z;
    float distant = 0.024 + ridge(turn,38.0,2.4);
    float mid = 0.005 + ridge(turn+0.030,60.0,14.8);
    float near = -0.018 + ridge(turn-0.076,100.0,7.0);
    sky = mix(sky, uMountain * (0.89 + 0.20*bestLight) + uHorizon*0.16,
      (1.0-smoothstep(distant-0.0020,distant+0.0020,el))*(0.78-air*0.20)*(1.0-ocean*0.90));
    sky = mix(sky, uMountain * 0.67 + uHorizon*(0.045+air*0.10),
      (1.0-smoothstep(mid-0.0020,mid+0.0020,el)) * (0.94-ocean*0.87));
    sky = mix(sky, uMountain * 0.36 + uHorizon*(0.032+air*0.12),
      (1.0-smoothstep(near-0.0020,near+0.0020,el))*(1.0-ocean*0.89));

    float bank = -0.018 + ringNoise(turn,6.9,138.0)*0.006*(1.0-ocean);
    float depth = max(0.0, bank-el);
    vec3 water = mix(uLake*0.61, uHorizon*0.27 + uLake*0.40, exp(-depth*19.0)*bestLight);
    float swell = ringNoise(turn+sin(el*61.0)*0.0055,el*166.0+t*0.33,113.0);
    float ripple = ringNoise(turn+swell*0.0024,el*285.0+t*0.53,220.0);
    water += uHorizon * (mix(swell,ripple,0.24)-0.5) * (0.030+0.061*exp(-depth*8.0));
    float shimmerAngle = az + 0.006*(swell-0.5);
    float moonLane = length(vec2(cos(shimmerAngle), sin(shimmerAngle))-vec2(cos(${moonBearing}),sin(${moonBearing})));
    water += uMoon * exp(-moonLane*34.0) * 0.11*exp(-depth*7.0)*(0.46+swell*0.54);
    const float cityCells = 728.0;
    float cityX = turn*cityCells;
    float swash = (swell-0.5)*0.25 + (ripple-0.5)*0.094;
    float reflection = 0.0, lights = 0.0;
    for (int k = -1; k <= 1; k++) {
      float localIndex = floor(cityX)+float(k);
      float index = mod(localIndex,cityCells);
      float strength = hash(vec2(index,11.0));
      float offset = cityX - localIndex - 0.22 - 0.58*hash(vec2(index,7.0));
      float level = bank + 0.004 + 0.008*hash(vec2(index,17.0));
      float weight = strength*strength * smoothstep(0.14,0.67,ringNoise(index/cityCells,8.0,76.0))
        * (1.0-smoothstep(0.86,1.18,abs(offset)));
      float twinkle = 0.88+0.12*sin(index*32.9+t*(0.51+strength*0.45));
      float width = 0.168+0.09*strength+0.16*smoothstep(0.0,0.10,depth);
      float column = (offset + swash*(0.45+0.55*smoothstep(0.0,0.07,depth)))/width;
      float tail = exp(-depth*(11.0+16.0*(1.0-strength)));
      float aboveLamp = (el-level)*310.0;
      reflection += weight*twinkle * exp(-column*column)*tail*(0.60+0.40*swell);
      lights += weight*twinkle*exp(-offset*offset*16.0-aboveLamp*aboveLamp);
    }
    vec3 gold = mix(vec3(1.0,0.45,0.15),uMoon,0.34);
    gold = mix(gold,mix(vec3(0.25,0.59,1.0),vec3(0.97,0.19,0.56),cloud),uSkyEffects.y);
    water += gold*reflection*(0.44-ocean*0.24);
    vec3 result = mix(water,sky,smoothstep(bank-0.0024,bank+0.0037,el));
    result += gold * lights * (0.58-ocean*0.39);
    vec3 haze = mix(uHorizon,uMiddle,0.22);
    float mistHeight = (el-bank)*39.0;
    result += haze * (0.042+air*0.11) * exp(-mistHeight*mistHeight) * (0.68+0.32*bestLight);

    vec2 bUv = vec2((mod(az-0.18+3.14159265,6.28318531)-3.14159265)/0.43,(el-0.065)/0.247);
    if (uAir.z>0.001 && min(bUv.x,bUv.y)>0.0 && max(bUv.x,bUv.y)<1.0) {
      vec4 blossoms = texture2D(uBranches,bUv);
      float edge = smoothstep(0.0,0.12,min(bUv.x,1.0-bUv.x))*smoothstep(0.0,0.10,bUv.y);
      result = mix(result,blossoms.rgb*0.94+uHorizon*0.023,blossoms.a*uAir.z*edge);
    }
    result += (hash(gl_FragCoord.xy)-0.5)*0.0025;
    gl_FragColor = vec4(result,1.0);
  }
`

function foregroundBlossoms() {
  const { el, ctx } = canvas(1024, 640)
  const rng = random(943)
  const branches = [
    { width: 40, points: [[1121, -20], [963, 90], [809, 124], [669, 171], [533, 154], [403, 198], [298, 217]] },
    { width: 26, points: [[906, 101], [833, 186], [727, 256], [655, 353], [587, 471]] },
    { width: 24, points: [[988, 71], [951, 176], [970, 268], [908, 374], [868, 510]] },
    { width: 15, points: [[737, 150], [640, 77], [517, 62], [431, 106], [326, 100]] },
    { width: 17, points: [[694, 281], [605, 270], [522, 296], [479, 345]] },
    { width: 15, points: [[874, 199], [795, 232], [741, 326], [735, 424]] },
    { width: 10, points: [[523, 158], [445, 143], [372, 165], [247, 200]] },
  ]
  const sprays: { x: number; y: number; size: number; tilt: number; cool: boolean }[] = []
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.filter = 'blur(6px)'
  for (const { width, points } of branches) {
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i]
      const [a, b] = points[i - 1]
      ctx.lineWidth = width * (1.16 - i / points.length)
      ctx.strokeStyle = 'rgba(29,20,34,0.77)'
      ctx.beginPath()
      ctx.moveTo(a, b)
      ctx.quadraticCurveTo(MathUtils.lerp(a, x, 0.49), MathUtils.lerp(b, y, 0.56) - 13, x, y)
      ctx.stroke()
      for (let j = 0; j < 2; j++) {
        const t = 0.24 + 0.50 * j + rng() * 0.14
        const startX = MathUtils.lerp(a, x, t)
        const startY = MathUtils.lerp(b, y, t) - 7
        const px = startX + (rng() - 0.5) * 91
        const py = startY + (j ? 1 : -1) * (18 + rng() * 31)
        ctx.lineWidth = 2.8 + width * 0.12
        ctx.beginPath()
        ctx.moveTo(startX, startY)
        ctx.quadraticCurveTo(MathUtils.lerp(startX, px, 0.38) + 6, py - 7, px, py)
        ctx.stroke()
        sprays.push({ x: px, y: py, size: 16 + rng() * 30, tilt: (rng() - 0.5) * 2.5, cool: rng() < 0.62 })
      }
    }
  }
  for (const { x, y, size, tilt, cool } of sprays) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(tilt)
    ctx.scale(1.36, 0.79)
    const underpaint = ctx.createRadialGradient(0, 0, size * 0.18, 0, 0, size * 1.29)
    underpaint.addColorStop(0, cool ? 'rgba(100,54,84,0.64)' : 'rgba(123,63,79,0.62)')
    underpaint.addColorStop(0.71, cool ? 'rgba(85,45,73,0.45)' : 'rgba(126,63,76,0.41)')
    underpaint.addColorStop(1, 'rgba(75,40,60,0)')
    ctx.fillStyle = underpaint
    ctx.fillRect(-size * 1.4, -size * 1.4, size * 2.8, size * 2.8)
    ctx.restore()
  }
  ctx.filter = 'blur(4.2px)'
  const tones = ['rgba(89,48,73,0.56)', 'rgba(155,95,114,0.64)', 'rgba(204,134,141,0.55)', 'rgba(234,164,162,0.40)']
  for (const { x, y, size, tilt, cool } of sprays) {
    for (let j = 0; j < 9; j++) {
      const angle = tilt + j * 2.399
      const radius = size * Math.sqrt(rng())
      const px = x + Math.cos(angle) * radius * 1.04
      const py = y + Math.sin(angle) * radius * 0.65
      const scale = size * (0.20 + rng() * 0.29)
      ctx.fillStyle = tones[Math.min(tones.length - 1, (j % 3) + Number(!cool))]
      ctx.beginPath()
      for (let k = 0; k < 5; k++) {
        const petal = angle + k * TAU / 5
        const u = px + Math.cos(petal) * scale * 0.49
        const v = py + Math.sin(petal) * scale * 0.49
        ctx.moveTo(u + Math.cos(petal) * scale * 0.59, v + Math.sin(petal) * scale * 0.59)
        ctx.ellipse(u, v, scale * 0.59, scale * 0.37, petal, 0, TAU)
      }
      ctx.fill()
    }
  }
  ctx.filter = 'none'
  return texture(el)
}

function woodMaps(anisotropy: number) {
  const w = 2048
  const h = 1024
  const color = canvas(w, h)
  const normal = canvas(w, h)
  const roughness = canvas(w, h)
  const tint = color.ctx.createImageData(w, h)
  const tangent = normal.ctx.createImageData(w, h)
  const rough = roughness.ctx.createImageData(w, h)
  const rng = random(774)
  const boards = [0, 0.116, 0.252, 0.369, 0.502, 0.611, 0.740, 0.863, 1]
  const tone = boards.map(() => (rng() - 0.5) * 13)
  const knots = boards.map(() => rng() * TAU)
  const relief = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h
    const board = boards.findIndex((edge) => edge > v) - 1
    const across = (v - boards[board]) / (boards[board + 1] - boards[board])
    const edge = Math.min(v - boards[board], boards[board + 1] - v)
    const seam = Math.exp(-((edge / 0.0032) ** 2))
    const bevel = Math.exp(-((edge / 0.0090) ** 2))
    const broad = 0.65 * Math.sin(across * TAU * 1.3 + knots[board])
    const phase = knots[board]
    for (let x = 0; x < w; x++) {
      const u = x / w * TAU
      const bend = 0.032 * Math.sin(u + phase + across*4.0) + 0.014 * Math.cos(u*3.0 + phase + across*2.8)
      const alongGrain = (across + bend) * TAU
      const fibre = 0.50 * Math.sin(alongGrain * 5.0 + Math.sin(u+phase)*0.7)
        + 0.25 * Math.sin(alongGrain * 9.4 + Math.sin(u*2.0-phase)*0.8)
        + 0.13 * Math.sin(alongGrain * 16.0 + Math.cos(u*3.0)*0.41)
        + 0.09 * Math.sin(alongGrain * 53 + Math.sin(u*5.0+phase)*1.1)
        + 0.035 * Math.sin(alongGrain * 147 + Math.cos(u*7.0)*0.7)
      const i = (y * w + x) * 4
      const grain = broad + fibre
      const value = tone[board] + grain * 7 - seam * 27 + (bevel - seam) * 3
      relief[y * w + x] = grain * 0.092 - bevel * 0.19 - seam * 0.13
      tint.data[i] = 54 + value
      tint.data[i + 1] = 60 + value
      tint.data[i + 2] = 75 + value
      tint.data[i + 3] = 255
      rough.data[i] = rough.data[i + 1] = rough.data[i + 2] = 192 + grain * 7 + seam * 13
      rough.data[i + 3] = 255
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const rgba = i * 4
      const dx = (relief[y * w + (x + w - 1) % w] - relief[y * w + (x + 1) % w]) * 2.6
      const dy = (relief[((y + 1) % h) * w + x] - relief[((y + h - 1) % h) * w + x]) * 2.6
      const n = 1 / Math.hypot(dx, dy, 1)
      tangent.data[rgba] = 127.5 + dx * n * 127.5
      tangent.data[rgba + 1] = 127.5 + dy * n * 127.5
      tangent.data[rgba + 2] = 127.5 + n * 127.5
      tangent.data[rgba + 3] = 255
    }
  }
  color.ctx.putImageData(tint, 0, 0)
  normal.ctx.putImageData(tangent, 0, 0)
  roughness.ctx.putImageData(rough, 0, 0)
  const maps = { map: repeating(color.el), normalMap: repeating(normal.el, false), roughnessMap: repeating(roughness.el, false) }
  for (const map of Object.values(maps)) {
    map.anisotropy = Math.max(1, anisotropy)
    map.generateMipmaps = true
    map.minFilter = LinearMipmapLinearFilter
    map.magFilter = LinearFilter
  }
  return maps
}

function tabletop(anisotropy: number) {
  const width = 44
  const depth = 40
  const geometry = new PlaneGeometry(width, depth)
  const { position, uv } = geometry.attributes
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 4.55 + 0.5, position.getY(i) / 3.18 + 0.5)

  const material = physical('#a3a9b4', 0.92, 0.038, 0.11)
  Object.assign(material, woodMaps(anisotropy))
  material.normalScale.set(0.30, 0.38)
  material.clearcoatRoughness = 0.48
  material.specularIntensity = 0.34
  material.transparent = true
  material.depthWrite = false
  const deck = new Mesh(geometry, material)
  deck.rotation.x = -Math.PI / 2
  deck.position.y = -0.002
  deck.renderOrder = -2
  deck.layers.set(ATMOSPHERE_LAYER)
  deck.receiveShadow = true

  // The reflector projects into the wood shader, so the tabletop only draws one surface.
  const mirror = new PlanarMirror(geometry, { textureWidth: 768, textureHeight: 432, clipBias: 0.001 }, 7)
  mirror.rotation.copy(deck.rotation)
  mirror.position.copy(deck.position)
  mirror.updateMatrixWorld()
  deck.onBeforeRender = (...args) => mirror.onBeforeRender(...args)
  const warmth = { value: 0 }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDeskReflection = mirror.material.uniforms.tDiffuse
    shader.uniforms.uDeskProject = mirror.material.uniforms.textureMatrix
    shader.uniforms.uDeskWarmth = warmth
    shader.vertexShader = 'uniform mat4 uDeskProject; varying vec4 vDeskReflection; varying vec3 vDeskWorld;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvDeskReflection = uDeskProject * vec4(position,1.0);\nvDeskWorld = (modelMatrix * vec4(position,1.0)).xyz;',
    )
    shader.fragmentShader = /* glsl */ `
      uniform sampler2D uDeskReflection;
      uniform float uDeskWarmth;
      varying vec4 vDeskReflection;
      varying vec3 vDeskWorld;
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
      vec2 mirrorUv = vDeskReflection.xy/vDeskReflection.w;
      vec2 frameEdge = min(mirrorUv,1.0-mirrorUv);
      float coverage = smoothstep(0.0,0.045,min(frameEdge.x,frameEdge.y));
      mirrorUv.y += sin(vDeskWorld.z*29.0+sin(vDeskWorld.x*3.1))*0.0009;
      vec3 reflection = texture2D(uDeskReflection,mirrorUv).rgb*0.64;
      reflection += texture2D(uDeskReflection,mirrorUv+vec2(0.002,0.006)).rgb*0.18;
      reflection += texture2D(uDeskReflection,mirrorUv-vec2(0.002,0.005)).rgb*0.18;
      float fresnel = pow(1.0-clamp(normalize(cameraPosition-vDeskWorld).y,0.0,1.0),2.0);
      float reach = max(7.6,length(cameraPosition.xz-vec2(0.39,0.03))+1.12);
      float distanceToDesk = length(cameraPosition.xz-vDeskWorld.xz);
      float edge = smoothstep(0.0,1.35,min(22.0-abs(vDeskWorld.x),20.0-abs(vDeskWorld.z)));
      float twilight = smoothstep(reach-1.6,reach+1.6,distanceToDesk);
      outgoingLight *= mix(1.0,0.51,twilight);
      outgoingLight += reflection * vec3(0.96+0.10*uDeskWarmth,0.85,0.82)
        * (0.065+fresnel*0.18) * coverage * (1.0-twilight*0.75);
      diffuseColor.a *= (1.0-smoothstep(reach,reach+3.55,distanceToDesk))*edge;
      #include <opaque_fragment>
    `)
  }
  const siding = physical('#171c26', 0.87, 0.04, 0.15)
  const openTop = new MeshBasicMaterial({ visible: false })
  const apron = new Mesh(new BoxGeometry(width, 0.72, depth), [siding, siding, openTop, siding, siding, siding])
  apron.position.y = deck.position.y - 0.36
  apron.layers.set(ATMOSPHERE_LAYER)
  return { deck, apron, warmth }
}

function contactShadow(x: number, z: number, w: number, d: number, opacity: number) {
  const { el, ctx } = canvas(128)
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 62)
  gradient.addColorStop(0, 'rgba(12,7,17,0.92)')
  gradient.addColorStop(0.62, 'rgba(12,7,17,0.68)')
  gradient.addColorStop(1, 'rgba(12,7,17,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const shadow = new Mesh(new PlaneGeometry(w, d), new MeshBasicMaterial({
    map: texture(el), transparent: true, depthWrite: false, opacity, polygonOffset: true, polygonOffsetFactor: -1,
  }))
  shadow.position.set(x, 0.0018, z)
  shadow.rotation.x = -Math.PI / 2
  shadow.renderOrder = 3
  return shadow
}

const mixColor = new Color()

export class BackdropRig {
  readonly root = new Group()
  private readonly desk = new Group()
  setDeskVisible(visible: boolean) { this.desk.visible = visible }
  private readonly sky: ShaderMaterial
  private readonly petals: InstancedMesh
  private readonly droplets: InstancedMesh
  private readonly deskWarmth: { value: number }
  private readonly shores = new Map<string, { layer?: GaussianSplatLayer, weight: number }>()
  private splatQuality: RenderQuality = 'ultra'
  private splatVisibility = 1

  constructor(theme: SkyTheme, anisotropy: number) {
    this.sky = new ShaderMaterial({
      side: BackSide, depthWrite: false, vertexShader: skyVertex, fragmentShader: skyFragment,
      uniforms: {
        uZenith: { value: new Color() }, uMiddle: { value: new Color() }, uHorizon: { value: new Color() },
        uMountain: { value: new Color() }, uLake: { value: new Color() }, uMoon: { value: new Color() },
        uAir: { value: new Vector4() }, uSkyEffects: { value: new Vector3() },
        uTime: { value: 0 }, uExplore: { value: 0 }, uBranches: { value: foregroundBlossoms() },
      },
    })
    const dome = new Mesh(new SphereGeometry(87, 40, 24), this.sky)
    dome.renderOrder = -10
    dome.frustumCulled = false
    const table = tabletop(anisotropy)
    this.deskWarmth = table.warmth
    this.root.add(dome, this.desk)
    this.desk.add(table.deck, table.apron, contactShadow(0.62, 0.25, 4.8, 3.85, 0.72), contactShadow(-1.97, -0.2, 2.6, 0.83, 0.58))
    const petals = physical('#eab1c0', 0.72, 0, 0.16)
    petals.side = DoubleSide
    this.petals = new InstancedMesh(petalGeometry(), petals, 70)
    const dewdrop = physical('#7d9aa5', 0.16, 0.45, 1)
    this.droplets = new InstancedMesh(new SphereGeometry(1, 9, 6), dewdrop, 44)
    const rng = random(9128)
    const transform = new Object3D()
    for (let i = 0; i < this.petals.count; i++) {
      const x = (rng() - 0.5) * 10.6
      const z = -2.5 + rng() * 7.0
      transform.position.set(x, 0.004, z)
      transform.rotation.set(0.1 * rng(), TAU * rng(), 0.4 * rng() - 0.2)
      transform.scale.setScalar(0.017 + rng() * 0.021)
      transform.updateMatrix()
      this.petals.setMatrixAt(i, transform.matrix)
      this.petals.setColorAt(i, new Color().setHSL(0.92 + 0.04 * rng(), 0.21 + 0.17 * rng(), 0.53 + 0.34 * rng()))
    }
    for (let i = 0; i < this.droplets.count; i++) {
      transform.position.set((rng() - 0.5) * 9.3, 0.005, -2.4 + rng() * 6.6)
      transform.rotation.set(0, rng() * TAU, 0)
      const size = 0.006 + rng() * 0.016
      transform.scale.set(size, size * 0.47, size * 0.71)
      transform.updateMatrix()
      this.droplets.setMatrixAt(i, transform.matrix)
    }
    this.petals.receiveShadow = this.droplets.receiveShadow = true
    this.petals.layers.set(ATMOSPHERE_LAYER)
    this.droplets.layers.set(ATMOSPHERE_LAYER)
    this.desk.add(this.petals, this.droplets)
    this.applyTheme(theme, theme, 1)
  }

  applyTheme(from: SkyTheme, to: SkyTheme, t: number) {
    const uniforms = this.sky.uniforms
    for (const [key, name] of [['zenith', 'uZenith'], ['middle', 'uMiddle'], ['horizon', 'uHorizon'], ['mountain', 'uMountain'], ['lake', 'uLake'], ['moon', 'uMoon']] as const) {
      uniforms[name].value.set(from[key]).lerp(mixColor.set(to[key]), t)
    }
    const branches = MathUtils.lerp(from.branches, to.branches, t)
    uniforms.uAir.value.set(
      MathUtils.lerp(from.mist, to.mist, t), MathUtils.lerp(from.stars, to.stars, t),
      branches, MathUtils.lerp(from.moonSize, to.moonSize, t),
    )
    const ocean = (theme: SkyTheme) => theme.ocean ?? MathUtils.smoothstep(theme.stars, 0.4, 0.95)
    uniforms.uSkyEffects.value.set(
      MathUtils.lerp(from.aurora ?? 0, to.aurora ?? 0, t),
      MathUtils.lerp(from.neon ?? 0, to.neon ?? 0, t),
      MathUtils.lerp(ocean(from), ocean(to), t),
    )
    this.petals.count = Math.round(branches * 70)
    this.droplets.count = Math.round((1 - branches) * 44)
  }

  mood(color:Color,weight:number,mist:number) {
    const uniforms=this.sky.uniforms
    for(const key of ['uZenith','uMiddle','uHorizon','uLake']) uniforms[key].value.lerp(color,weight*(key==='uHorizon'?1:.49))
    uniforms.uAir.value.x=mist
  }

  setSplatQuality(quality: RenderQuality) {
    this.splatQuality = quality
    for (const shore of this.shores.values()) shore.layer?.setQuality(quality)
  }

  getSplatInstances() {
    let count = 0
    for (const { layer } of this.shores.values()) {
      if (layer?.mesh.visible) count += layer.mesh.geometry.instanceCount
    }
    return count
  }

  private addShore(id: string, weight: number) {
    if (weight <= 0 || this.shores.has(id)) return
    const points = createBackdropSplats(id)
    // Cache an empty result for unsupported themes, too, so a blueprint never
    // inherits the previous track's colours or allocates a new list each frame.
    const layer = points.length ? new GaussianSplatLayer(points, {
      renderOrder: 1, drift: .025, growthWidth: .36, nearFade: 1.05,
    }) : undefined
    if (layer) {
      layer.mesh.name = 'Distant shore / ' + id
      // Stage-space platter centre and nominal waterline (record + .047).
      layer.mesh.position.set(.63, .44, .09)
      layer.setQuality(this.splatQuality)
      this.root.add(layer.mesh)
    }
    this.shores.set(id, { layer, weight })
  }

  applySplatTheme(fromId: string, toId: string, progress: number) {
    const mix = fromId === toId ? 1 : MathUtils.clamp(progress, 0, 1)
    // Keep two draws only during the sky crossfade. An instant select can
    // interrupt a transition and must also retire any unrelated shore.
    for (const [id, shore] of this.shores) {
      shore.weight = id === toId ? mix : id === fromId ? 1 - mix : 0
      if (!shore.weight) {
        shore.layer?.dispose()
        this.shores.delete(id)
      }
    }
    this.addShore(fromId, 1 - mix)
    this.addShore(toId, mix)
  }

  disposeSplats() {
    for (const shore of this.shores.values()) shore.layer?.dispose()
    this.shores.clear()
  }

  update(elapsed: number, audio: AudioFeatures, immersion: number, dt = 1 / 60, settled = false) {
    this.sky.uniforms.uTime.value = elapsed
    this.sky.uniforms.uExplore.value = immersion
    this.deskWarmth.value = audio.energy
    // A walk may start from the vinyl desk. Fade only when both walk and
    // world are inactive; the ocean horizon stays put while the record spins.
    const target = this.desk.visible ? immersion : 1
    this.splatVisibility = MathUtils.damp(this.splatVisibility, target, 6, dt)
    for (const { layer, weight } of this.shores.values()) {
      layer?.setSettled(settled)
      layer?.update(elapsed, Math.min(1, 2 * weight), audio, this.splatVisibility * weight)
    }
  }
}
