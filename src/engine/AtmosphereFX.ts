import { AdditiveBlending, Color, DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three'
import type { AudioFeatures } from '../types'

export const moods = [
  ['原曲 Auto','','','',0,1], ['晨雾 Dawn','#ffe5bd','#a0ddeb','#ffe6cb',.93,1.13],
  ['暮色 Dusk','#ff9964','#a78bea','#e97864',.51,.86], ['月夜 Midnight','#8bbcfe','#4965ba','#122661',.32,.52],
] as const

export class AtmosphereFX {
  readonly root = new Group()
  private uniforms = { clock:{value:0}, tint:{value:new Color()}, power:{value:0}, haze:{value:0} }
  constructor() {
    for (let index=0; index<25; index++) {
      const mist = index >= 5
      const plane = new Mesh(new PlaneGeometry(1,1),new ShaderMaterial({
        transparent:true, depthWrite:false, side:DoubleSide, blending:AdditiveBlending,
        uniforms:{...this.uniforms, phase:{value:index*3.19}, mist:{value:mist}},
        vertexShader:`varying vec2 st; varying float facing;
          void main(){st=uv; vec4 eye=modelViewMatrix*vec4(position,1.);
          facing=abs(dot(normalize(normalMatrix*normal),normalize(eye.xyz)));
          gl_Position=projectionMatrix*eye;}`,
        fragmentShader:`varying vec2 st; varying float facing; uniform bool mist;
          uniform float clock,phase,power,haze; uniform vec3 tint;
          float hash(vec2 cell){return fract(sin(dot(cell,vec2(37.3,79.8)))*4381.23);}
          float noiseField(vec2 point){
            vec2 cell=floor(point), f=fract(point); f=f*f*(3.-2.*f);
            return mix(mix(hash(cell),hash(cell+vec2(1,0)),f.x),mix(hash(cell+vec2(0,1)),hash(cell+1.),f.x),f.y);
          }
          float fbm(vec2 point){return .56*noiseField(point)+.28*noiseField(point*2.11)+.16*noiseField(point*4.23);}
          void main(){ float t=clock*.34+phase; vec2 p=st*2.-1.;
          float n=sin(p.x*7.+t+p.y*.6)+.45*sin(p.x*17.-t*1.6+p.y*1.3);
          float edge=max(0.,1.-p.x*p.x); float fade=smoothstep(.01,.32,facing);
          float cloud=fbm(p*vec2(4.,1.8)+vec2(t,phase));
          float a=mist ? haze*pow(max(0.,1.-dot(p,p)),2.)*exp(-4.*pow(abs(p.y+.15*n),2.))*smoothstep(.12,.82,cloud)
            : power*pow(edge,3.)*(.48+.55*cloud+.16*n)*smoothstep(0.,.38,st.y)*(1.-smoothstep(.62,1.,st.y));
          gl_FragColor=vec4(mist?mix(tint,vec3(.72,.85,1.),.62):tint,a*fade);}`,
      }))
      plane.raycast=()=>{}
      plane.scale.set(index>=13?4.6:mist?1.75:.34+index%3*.25,index>=13?.76:mist?.33:5.6,1)
      plane.rotation.set(0,mist?index*Math.PI/4:index*.19-.4,mist?0:-.54)
      plane.position.set((index-2)*.46,1.32,index%2*.66-.47)
      this.root.add(plane)
    }
  }
  update(time:number,growth:number,audio:AudioFeatures,underwater:boolean,key:Color,density:number,boundless:boolean) {
    const uniforms=this.uniforms
    uniforms.clock.value=time
    uniforms.tint.value.copy(key)
    if(underwater) uniforms.tint.value.set('#55edff').lerp(key,.15)
    uniforms.power.value=growth*(underwater?.23:.083)*(1+audio.energy*.65+audio.beat*.18)
    uniforms.haze.value=growth*(boundless?.12+density*.19:.045+density*.105)
    this.root.children.forEach((plane,index)=>{
      plane.visible=index<13 || boundless
      if(index<5) {
        plane.rotation.z=-.54+.093*Math.sin(time*.23+index*.43)
        plane.position.x=(index-2)*.46+.26*Math.sin(time*.19+index*.31)
        return
      }
      const angle=index*Math.PI/4+.17*Math.sin(time*.16+index)
      const radius=index<13?1.02:2.3+(index%4)*.89
      plane.position.set(Math.sin(angle)*radius,.142+.067*Math.sin(time*.39+index),Math.cos(angle)*radius)
    })
  }
}
