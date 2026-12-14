import { Vector2 } from 'three'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'

export class CinemaGradePass extends ShaderPass {
  constructor() {
    super({
      uniforms: { tDiffuse: { value: null }, pixel: { value: new Vector2() }, overview: { value: 1 } },
      vertexShader: `varying vec2 coord;
        void main(){ coord=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 coord;
        uniform sampler2D tDiffuse;
        uniform vec2 pixel;
        uniform float overview;
        void main(){
          vec4 source=texture2D(tDiffuse,coord);
          vec3 color=source.rgb;
          float blur=overview*smoothstep(.285,.51,abs(coord.y-.49));
          if(blur>.001){
            vec2 offset=pixel*blur*1.85;
            vec3 taps=vec3(0.);
            for(int tap=0;tap<6;tap++){
              float angle=float(tap)*1.04719755;
              taps+=texture2D(tDiffuse,coord+offset*vec2(cos(angle),sin(angle))).rgb;
            }
            color=.25*color+.125*taps;
          }
          color=mix(color,smoothstep(vec3(0.),vec3(1.),color),.115);
          color*=1.-vec3(.004,.017,.041)*smoothstep(vec3(.63),vec3(1.),color);
          vec2 frame=coord*2.-1.;
          color*=1.-.16*smoothstep(.28,2.,dot(frame,frame));
          gl_FragColor=vec4(color,source.a);
        }`,
    })
  }

  override setSize(width: number, height: number) {
    this.uniforms.pixel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height))
  }
}
