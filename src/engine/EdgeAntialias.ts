import { Vector2 } from 'three'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'

export class EdgeAntialias extends ShaderPass {
  constructor() {
    super({
      name: 'Screen-space edge antialiasing',
      uniforms: { tDiffuse: { value: null }, pixel: { value: new Vector2() } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 pixel;
        varying vec2 vUv;
        const vec3 weights = vec3(0.299,0.587,0.114);
        float luma(vec2 offset) {
          return dot(texture2D(tDiffuse,vUv+pixel*offset).rgb,weights);
        }
        void main() {
          vec3 center = texture2D(tDiffuse,vUv).rgb;
          float nw=luma(vec2(-1, 1)), ne=luma(vec2(1, 1));
          float sw=luma(vec2(-1,-1)), se=luma(vec2(1,-1));
          float low=min(dot(center,weights),min(min(nw,ne),min(sw,se)));
          float high=max(dot(center,weights),max(max(nw,ne),max(sw,se)));
          vec2 edge=vec2(-nw-ne+sw+se,nw+sw-ne-se);
          float bias=max((nw+ne+sw+se)*0.03125,0.0078125);
          vec2 along=clamp(edge/(min(abs(edge.x),abs(edge.y))+bias),-6.0,6.0)*pixel;
          vec3 inner=0.5*(texture2D(tDiffuse,vUv-along/6.0).rgb+texture2D(tDiffuse,vUv+along/6.0).rgb);
          vec3 outer=inner*0.5+0.25*(texture2D(tDiffuse,vUv-along*0.5).rgb+texture2D(tDiffuse,vUv+along*0.5).rgb);
          float blended=dot(outer,weights);
          vec3 resolved=mix(inner,outer,step(low,blended)*step(blended,high));
          float edgeWeight=smoothstep(0.023,0.099,high-low);
          gl_FragColor=vec4(mix(center,resolved,edgeWeight),1.0);
        }
      `,
    })
  }

  override setSize(width: number, height: number) {
    this.uniforms.pixel.value.set(1 / width, 1 / height)
  }
}
