import { Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { TrackItem, CoverArt } from '../types'
import { albumTexture } from './AlbumArtGenerator'
import { box, physical, standard } from './geometry'

export class AlbumStand {
  readonly root = new Group()
  private readonly sleeve = new Group()
  private readonly edge = standard('#162937', 0.64, 0.12)
  private readonly print = new MeshStandardMaterial({ roughness: 0.78, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0.24 })

  constructor(track: TrackItem) {
    this.root.position.set(-1.89, 0, -0.56)
    this.root.rotation.y = -0.16
    const ebony = physical('#231a25', 0.32, 0.18, 0.85)
    const brass = physical('#c8a877', 0.32, 0.69, 0.27)
    const stand = new Mesh(new RoundedBoxGeometry(1.93, 0.102, 0.40, 3, 0.036), ebony)
    stand.position.set(0, 0.069, 0.06)
    stand.castShadow = stand.receiveShadow = true
    const seating = new Mesh(new RoundedBoxGeometry(1.81, 0.072, 0.22, 3, 0.020), ebony)
    seating.position.set(0, 0.132, 0.089)
    seating.castShadow = true
    const strip = box(1.80, 0.013, 0.014, brass, 0, 0.09, 0.261)
    const lip = box(1.75, 0.02, 0.028, brass, 0, 0.165, 0.15)
    this.root.add(stand, seating, strip, lip, this.sleeve)

    const jacket = new Mesh(new RoundedBoxGeometry(1.83, 1.83, 0.064, 3, 0.013), this.edge)
    jacket.position.y = 0.917
    jacket.castShadow = jacket.receiveShadow = true
    this.sleeve.add(jacket)
    for (const face of [-1, 1]) {
      const artwork = new Mesh(new PlaneGeometry(1.810, 1.810), this.print)
      artwork.position.set(0, 0.917, face * 0.0325)
      artwork.rotation.y = face < 0 ? Math.PI : 0
      artwork.receiveShadow = true
      this.sleeve.add(artwork)
    }
    this.setTrack(track)
    this.pose(0, 1)
  }

  setTrack(track: TrackItem, cover?: CoverArt) {
    this.print.map?.dispose()
    this.print.map = this.print.emissiveMap = albumTexture(track, cover)
    this.print.needsUpdate = true
    this.edge.color.set(cover?.bgBottom ?? (track.id === 'sakura' ? '#23404c' : track.id === 'jiangnan' ? '#becac1' : '#36444b'))
  }

  pose(slide: number, lift: number) {
    this.sleeve.position.set(slide * 0.25, 0.151 + (1 - lift) * 0.20, 0.064 - (1 - lift) * 0.29)
    this.sleeve.rotation.set(-0.055 - (1 - lift) * 0.20, slide * 0.56, slide * 0.047)
    this.sleeve.scale.setScalar(0.90 + 0.10 * lift)
    this.sleeve.visible = lift > 0.035
  }
}
