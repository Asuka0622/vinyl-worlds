import { canvas, random, TAU, texture } from './geometry'
import type { CoverArt, TrackItem } from '../types'

const mincho = '"Yu Mincho", "MS Mincho", "Songti SC", SimSun, "Noto Serif CJK JP", serif'
const artCache = new WeakMap<TrackItem, HTMLCanvasElement>()

function tracked(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number) {
  for (const char of text) {
    ctx.fillText(char, x, y)
    x += ctx.measureText(char).width + gap
  }
}

function seal(ctx: CanvasRenderingContext2D, x: number, y: number, char: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-0.055)
  ctx.fillStyle = '#af4135'
  ctx.fillRect(-28, -28, 56, 56)
  ctx.strokeStyle = '#f5cb9c'
  ctx.lineWidth = 1.8
  ctx.strokeRect(-23, -23, 46, 46)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '29px ' + mincho
  ctx.fillStyle = '#f4d7ac'
  ctx.fillText(char, 0, 1, 44)
  ctx.restore()
}

function bloom(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rotation: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rotation)
  ctx.fillStyle = color
  for (let i = 0; i < 5; i++) {
    ctx.rotate(TAU / 5)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(-size * 0.54, -size * 0.31, -size * 0.62, -size, -size * 0.15, -size)
    ctx.lineTo(0, -size * 0.82)
    ctx.lineTo(size * 0.15, -size)
    ctx.bezierCurveTo(size * 0.62, -size, size * 0.54, -size * 0.31, 0, 0)
    ctx.fill()
  }
  ctx.fillStyle = '#a35d62'
  ctx.beginPath()
  ctx.arc(0, 0, size * 0.13, 0, TAU)
  ctx.fill()
  ctx.restore()
}

function ridge(ctx: CanvasRenderingContext2D, color: string, points: [number, number][]) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(-20, 1030)
  ctx.lineTo(...points[0])
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    ctx.quadraticCurveTo(...a, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
  }
  ctx.lineTo(...points.at(-1)!)
  ctx.lineTo(1050, 1030)
  ctx.closePath()
  ctx.fill()
}

function paper(ctx: CanvasRenderingContext2D, seed: number) {
  const rng = random(seed)
  for (let i = 0; i < 37500; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(249,224,190,0.055)' : 'rgba(9,18,28,0.13)'
    ctx.fillRect(rng() * 1024, rng() * 1024, 0.4 + rng() * 2.2, 0.4 + rng() * 1.5)
  }
  ctx.strokeStyle = 'rgba(245,231,200,0.24)'
  for (let i = 0; i < 90; i++) {
    const x = rng() * 1024
    const y = rng() < 0.5 ? rng() * 37 : 987 + rng() * 37
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + rng() * 12, y + rng() * 2)
    ctx.stroke()
  }
}

function printTitles(ctx: CanvasRenderingContext2D, track: TrackItem, ink: string, sealText: string) {
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.strokeStyle = ink
  ctx.globalAlpha = 0.8
  ctx.lineWidth = 3
  ctx.strokeRect(32, 30, 960, 964)
  ctx.globalAlpha = 0.43
  ctx.lineWidth = 1
  ctx.strokeRect(41, 39, 942, 946)
  ctx.globalAlpha = 1
  ctx.fillStyle = ink
  ctx.font = '600 20px Georgia, serif'
  tracked(ctx, track.roman, 65, 104, 4.5)

  ctx.textAlign = 'center'
  ctx.font = (track.title.length > 3 ? '104px ' : '131px ') + mincho
  const advance = track.title.length > 3 ? 113 : 143
  Array.from(track.title).forEach((character, i) => {
    ctx.save()
    ctx.translate(145 + [0, 3, -4, 1][i], 271 + advance * i)
    ctx.rotate([0.025, -0.022, 0.019, -0.02][i])
    ctx.fillText(character, 0, 0)
    ctx.restore()
  })
  seal(ctx, 112, 301 + advance * track.title.length, sealText)

  ctx.textAlign = 'left'
  ctx.fillStyle = ink
  ctx.font = track.id === 'sakura' ? 'italic 43px Georgia, serif' : '38px ' + mincho
  ctx.fillText(track.artist, 74, 936)
  ctx.font = '15px Georgia, serif'
  tracked(ctx, 'VINYL WORLDS', 75, 959, 3.3)

  ctx.textAlign = 'right'
  ctx.font = '21px ' + mincho
  ctx.fillText('音境黑胶', 949, 950)
}

function sakura(ctx: CanvasRenderingContext2D, track: TrackItem) {
  const background = ctx.createLinearGradient(0, 0, 761, 1024)
  background.addColorStop(0, '#142b3b')
  background.addColorStop(0.56, '#102837')
  background.addColorStop(1, '#173d48')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, 1024, 1024)
  const moon = ctx.createLinearGradient(463, 151, 868, 590)
  moon.addColorStop(0, '#dbc29a')
  moon.addColorStop(1, '#ac8c63')
  ctx.fillStyle = moon
  ctx.beginPath()
  ctx.ellipse(687, 340, 181, 190, -0.15, 0, TAU)
  ctx.fill()

  ridge(ctx, '#316371', [[-20, 776], [104, 734], [216, 770], [363, 655], [451, 708], [537, 664], [629, 691], [686, 660], [773, 688], [888, 744], [1048, 707]])
  ridge(ctx, '#234a58', [[-20, 821], [143, 773], [250, 833], [398, 745], [506, 775], [571, 730], [705, 774], [815, 735], [971, 817], [1050, 794]])
  ridge(ctx, '#133544', [[-20, 889], [155, 852], [286, 887], [414, 815], [514, 810], [611, 838], [749, 817], [887, 864], [1048, 825]])

  const twigs = [
    [[990, 904], [902, 776], [832, 697], [752, 635], [661, 568], [590, 465], [576, 344], [569, 235]],
    [[854, 715], [758, 688], [690, 694], [608, 719], [504, 704], [419, 748], [337, 795]],
    [[679, 587], [601, 568], [529, 526], [481, 469], [459, 421]],
    [[605, 497], [563, 433], [526, 362], [534, 291], [508, 258]],
    [[579, 380], [602, 315], [622, 266], [620, 213], [648, 181]],
    [[577, 349], [546, 309], [495, 332], [467, 303]],
    [[506, 707], [451, 682], [400, 689], [346, 623]],
    [[421, 749], [413, 823], [361, 866], [334, 872]],
    [[470, 470], [393, 523], [366, 572]],
    [[762, 643], [790, 599], [843, 574]],
  ]
  const rng = random(324)
  twigs.forEach((twig, index) => {
    const root = index === 0 ? 29 : index === 1 ? 14 : 8
    for (let i = 1; i < twig.length; i++) {
      const [x0, y0] = twig[i - 1]
      const [x1, y1] = twig[i]
      ctx.strokeStyle = i % 2 ? '#101c26' : '#17262e'
      ctx.lineWidth = Math.max(1.5, root * (1 - (i - 1) / twig.length) ** 1.4)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.quadraticCurveTo((x0 + x1) / 2 + 7, (y0 + y1) / 2 - 6, x1, y1)
      ctx.stroke()
      if (i < 2 && index < 2) continue
      for (let j = 0; j < 8 + rng() * 10; j++) {
        const position = rng()
        const offset = (rng() - 0.5) * 53
        const x = x1 + (x0 - x1) * position + offset
        const y = y1 + (y0 - y1) * position + (rng() - 0.5) * 55
        bloom(ctx, x, y, 2 + rng() * 7.5, rng() * TAU, ['#efd4cf', '#d59c9d', '#e6b3b6', '#bd808a'][j % 4])
      }
    }
  })
  for (let i = 0; i < 58; i++) {
    const x = 275 + rng() * 440
    const y = 329 + rng() * 502
    ctx.fillStyle = rng() > 0.4 ? '#dcb3b6' : '#ad7887'
    ctx.beginPath()
    ctx.ellipse(x, y, 1.4 + rng() * 3.4, 1 + rng() * 2, rng() * TAU, 0, TAU)
    ctx.fill()
  }
  paper(ctx, 392)
  printTitles(ctx, track, '#e6dbbe', '桜')
}

function jiangnan(ctx: CanvasRenderingContext2D, track: TrackItem) {
  const paperWash = ctx.createLinearGradient(0, 0, 0, 1024)
  paperWash.addColorStop(0, '#dce2d7')
  paperWash.addColorStop(0.43, '#cbdacf')
  paperWash.addColorStop(1, '#648580')
  ctx.fillStyle = paperWash
  ctx.fillRect(0, 0, 1024, 1024)
  ctx.fillStyle = '#f2eadd'
  ctx.beginPath()
  ctx.arc(768, 261, 125, 0, TAU)
  ctx.fill()
  ridge(ctx, '#99b1ad', [[0, 570], [185, 532], [321, 440], [396, 491], [488, 436], [576, 498], [703, 419], [811, 498], [928, 526], [1025, 496]])
  ridge(ctx, '#739295', [[0, 636], [200, 552], [402, 616], [540, 536], [639, 580], [752, 522], [884, 572], [1040, 546]])
  ctx.fillStyle = '#8aa8a1'
  ctx.fillRect(0, 694, 1024, 132)
  const rng = random(4351)
  for (let i = 0; i < 12; i++) {
    const x = 272 + i * 57
    const y = 638 - rng() * 74
    const w = 51 + rng() * 32
    ctx.fillStyle = i % 2 ? '#d6ded1' : '#baccc3'
    ctx.fillRect(x, y, w, 703 - y)
    ctx.fillStyle = '#253b49'
    ctx.beginPath()
    ctx.moveTo(x - 9, y + 9)
    ctx.quadraticCurveTo(x + w * 0.2, y - 9, x + w * 0.49, y - 31)
    ctx.quadraticCurveTo(x + w * 0.74, y - 15, x + w + 10, y + 10)
    ctx.fill()
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = j ? '#c3a26c' : '#526866'
      ctx.fillRect(x + 12 + j * 25, y + 34, 11, 18)
    }
  }
  ctx.strokeStyle = '#344d52'
  ctx.lineWidth = 14
  ctx.beginPath()
  ctx.moveTo(369, 747)
  ctx.bezierCurveTo(479, 679, 599, 703, 682, 752)
  ctx.stroke()
  ctx.fillStyle = '#2b444a'
  ctx.beginPath()
  ctx.moveTo(591, 824)
  ctx.quadraticCurveTo(721, 802, 864, 814)
  ctx.lineTo(820, 835)
  ctx.lineTo(631, 839)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(736, 811, 50, 38, 0, Math.PI, TAU)
  ctx.fill()
  for (let i = 0; i < 390; i++) {
    const x = rng() * 1024
    const y = 706 + rng() * 160
    ctx.fillStyle = i % 3 ? 'rgba(214,229,213,0.17)' : 'rgba(44,77,85,0.2)'
    ctx.fillRect(x, y, rng() * 107, 0.8 + rng() * 2)
  }
  ctx.strokeStyle = 'rgba(29,61,67,0.5)'
  for (let i = 0; i < 24; i++) {
    ctx.lineWidth = 0.5 + rng() * 2
    ctx.beginPath()
    ctx.moveTo(1025, 227 + rng() * 49)
    ctx.quadraticCurveTo(872 - rng() * 91, 276, 854 - rng() * 135, 410 + rng() * 92)
    ctx.stroke()
  }
  paper(ctx, 64)
  printTitles(ctx, track, '#233e4d', '瓷')
}

function seaTrain(ctx: CanvasRenderingContext2D, track: TrackItem) {
  const gradient = ctx.createLinearGradient(0, 0, 0, 1024)
  for (const [offset, color] of [[0, '#162541'], [0.46, '#7b5365'], [0.61, '#e8a778'], [0.63, '#767680'], [1, '#183941']] as const) {
    gradient.addColorStop(offset, color)
  }
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 1024, 1024)
  const rng = random(652)
  for (let i = 0; i < 174; i++) {
    ctx.fillStyle = 'rgba(255,235,194,' + (rng() * 0.6).toFixed(2) + ')'
    ctx.fillRect(rng() * 1024, rng() * 444, 1 + rng() * 4, 1 + rng() * 3)
  }
  const sun = ctx.createRadialGradient(732, 572, 4, 732, 572, 172)
  sun.addColorStop(0, '#ffe1a6')
  sun.addColorStop(0.38, '#fad197')
  sun.addColorStop(0.45, 'rgba(248,167,122,0.63)')
  sun.addColorStop(1, 'rgba(255,181,123,0)')
  ctx.fillStyle = sun
  ctx.fillRect(530, 390, 440, 240)
  for (let i = 0; i < 490; i++) {
    const y = 625 + rng() * 299
    const x = 726 + (rng() - 0.5) * (290 + (y - 620) * 3)
    ctx.fillStyle = i % 3 ? 'rgba(247,187,131,0.16)' : 'rgba(36,52,69,0.22)'
    ctx.fillRect(x, y, 3 + rng() * 94, 0.8 + rng() * 3)
  }
  ctx.fillStyle = '#292b3c'
  ctx.fillRect(307, 774, 638, 13)
  for (let car = 0; car < 3; car++) {
    const x = 336 + car * 194
    ctx.fillStyle = '#382733'
    ctx.beginPath()
    ctx.roundRect(x, 704, 182, 69, [13, 13, 2, 2])
    ctx.fill()
    ctx.fillStyle = '#a25c55'
    ctx.fillRect(x + 2, 726, 178, 25)
    for (let i = 0; i < 6; i++) {
      const light = x + 10 + i * 28
      ctx.fillStyle = '#f6d49c'
      ctx.fillRect(light, 728, 18, 15)
      ctx.fillStyle = 'rgba(255,184,112,0.22)'
      ctx.fillRect(light, 789, 11, 15 + rng() * 28)
    }
  }
  paper(ctx, 917)
  printTitles(ctx, track, '#f4dfb8', '海')
}

function artworkSeed(id: string) {
  return Array.from(id).reduce((hash, letter) => Math.imul(hash ^ letter.codePointAt(0)!, 16777619), 2166136261)
}

function line(ctx: CanvasRenderingContext2D, points: [number, number][]) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (const point of points.slice(1)) ctx.lineTo(...point)
}

function coverTown(ctx: CanvasRenderingContext2D, cover: CoverArt, rng: () => number) {
  const houses = [[290, 610, 107, 81], [420, 568, 138, 113], [575, 605, 93, 109], [688, 586, 148, 87], [860, 626, 115, 74]]
  for (const [x, y, w, h] of houses) {
    ctx.fillStyle = cover.text
    ctx.globalAlpha = .83
    ctx.fillRect(x, y - h, w, h)
    ctx.globalAlpha = 1
    ctx.fillStyle = cover.bgTop
    line(ctx, [[x-12, y-h+2], [x+8, y-h-14], [x+9, y-h-36], [x+37, y-h-34],
      [x+w*.54, y-h-49], [x+w-16, y-h-16], [x+w+13, y-h-9], [x+w+17, y-h+3]])
    ctx.fill()
    for (let j = 0; j < 3; j++) {
      ctx.fillStyle = j === 1 ? cover.moon : cover.bgBottom
      const left = x + 13 + j * (w - 21) / 3
      ctx.fillRect(left, y - h * .61, w * .13, h * .29)
      ctx.fillStyle = cover.bgTop
      ctx.fillRect(left, y - h * .49, w * .13, 2)
    }
  }
  ctx.strokeStyle = cover.accent
  for (let i = 0; i < 86; i++) {
    const x = 185 + rng() * 787
    const y = 598 + rng() * 104
    ctx.globalAlpha = .10 + rng() * .27
    ctx.lineWidth = .7 + rng() * 2.2
    line(ctx, [[x, y], [x + 8 + rng() * 82, y]])
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

function coverRail(ctx: CanvasRenderingContext2D, cover: CoverArt) {
  ctx.strokeStyle = cover.text
  ctx.lineWidth = 2
  ctx.globalAlpha = .67
  line(ctx, [[94, 604], [935, 569]])
  ctx.stroke()
  ctx.globalAlpha = 1
  for (let i = 0; i < 3; i++) {
    const x = 249 + i * 189
    const y = 551 - i * 8
    ctx.fillStyle = cover.bgTop
    ctx.beginPath()
    ctx.roundRect(x, y - 29, 183, 70, [18, 16, 2, 2])
    ctx.fill()
    ctx.fillStyle = cover.accent
    ctx.fillRect(x + 5, y + 18, 172, 14)
    for (let j = 0; j < 7; j++) ctx.fillRect(x + 10 + 23 * j, y - 19, 18, 28)
    ctx.fillStyle = cover.moon
    for (let j = 0; j < 7; j++) ctx.fillRect(x + 12 + 23 * j, y - 17, 14, 22)
  }
}

function coverClock(ctx: CanvasRenderingContext2D, cover: CoverArt, x: number, y: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.strokeStyle = cover.accent
  for (let i = 0; i < 4; i++) {
    ctx.globalAlpha = .63 - i * .11
    ctx.lineWidth = i % 2 ? 1 : 2.2
    ctx.beginPath()
    ctx.ellipse(0, 0, 177 + i * 29, 167 + i * 20, -.21, 0, TAU)
    ctx.stroke()
  }
  ctx.globalAlpha = .76
  for (let i = 0; i < 60; i++) {
    ctx.rotate(TAU / 60)
    ctx.lineWidth = i % 5 ? 1 : 2
    line(ctx, [[0, -192], [0, i % 5 ? -200 : -209]])
    ctx.stroke()
  }
  ctx.lineWidth = 2.2
  line(ctx, [[-38, 92], [0, 0], [57, -133]])
  ctx.stroke()
  ctx.restore()
}

function coverBranches(ctx: CanvasRenderingContext2D, cover: CoverArt, rng: () => number) {
  ctx.lineCap = 'round'
  ctx.strokeStyle = cover.bgTop
  ctx.lineWidth = 28
  ctx.beginPath()
  ctx.moveTo(1010, 692)
  ctx.bezierCurveTo(818, 451, 667, 458, 516, 308)
  ctx.bezierCurveTo(462, 255, 429, 197, 386, 155)
  ctx.stroke()
  for (let i = 0; i < 15; i++) {
    const x = 395 + 34 * i
    const y = 168 + i * 29 + Math.sin(i * .5) * 31
    const spread = 72 + rng() * 96
    const side = i % 2 ? 1 : -1
    ctx.lineWidth = 4 + rng() * 6
    ctx.beginPath()
    ctx.moveTo(x + 26, y + 26)
    ctx.quadraticCurveTo(x + spread * .31 * side, y - 23, x + spread * side, y - spread * .56)
    ctx.stroke()
    for (let j = 0; j < 13; j++) {
      const dx = (rng() - .47) * spread
      const dy = (rng() - .50) * spread * .80
      ctx.globalAlpha = .51 + rng() * .47
      bloom(ctx, x + spread * side + dx, y - spread * .56 + dy, 3.8 + rng() * 12, rng() * TAU,
        rng() > .8 ? cover.moon : cover.accent)
    }
  }
  ctx.globalAlpha = 1
}

function coverSnow(ctx: CanvasRenderingContext2D, cover: CoverArt, rng: () => number) {
  const drifts = [[-20, 635], [170, 560], [313, 596], [531, 537], [740, 568], [880, 510], [1048, 552]] as [number, number][]
  ctx.globalAlpha = .39
  ridge(ctx, cover.text, drifts)
  ctx.globalAlpha = 1
  for (let i = 0; i < 20; i++) {
    const x = 72 + rng() * 880
    const y = 560 + rng() * 110
    const h = 32 + rng() * 102
    ctx.fillStyle = i % 2 ? cover.bgTop : cover.bgBottom
    for (let tier = 0; tier < 4; tier++) {
      const w = h * (.13 + tier * .044)
      const end = y - h + tier * h * .21
      line(ctx, [[x, end], [x-w, end+h*.45], [x+w, end+h*.45]])
      ctx.fill()
    }
  }
  ctx.fillStyle = cover.bgTop
  ctx.fillRect(510, 522, 177, 111)
  line(ctx, [[470, 533], [599, 429], [729, 533]])
  ctx.fill()
  ctx.strokeStyle = cover.accent
  ctx.lineWidth = 8
  ctx.stroke()
  ctx.fillStyle = cover.moon
  for (let i = 0; i < 3; i++) ctx.fillRect(536 + i * 43, 561, 23, 28)
}

function coverLanterns(ctx: CanvasRenderingContext2D, cover: CoverArt, rng: () => number) {
  for (let i = 0; i < 16; i++) {
    const x = 117 + rng() * 800
    const y = 171 + rng() * 510
    const width = i < 5 ? 35 + rng() * 31 : 7 + rng() * 20
    const light = ctx.createRadialGradient(x, y, 0, x, y, width * 2.1)
    light.addColorStop(0, cover.moon)
    light.addColorStop(1, cover.accent + '00')
    ctx.globalAlpha = .56
    ctx.fillStyle = light
    ctx.fillRect(x - width * 2.1, y - width * 2.1, width * 4.2, width * 4.2)
    ctx.globalAlpha = .95
    ctx.fillStyle = cover.accent
    ctx.beginPath()
    ctx.ellipse(x, y, width * .71, width * .9, -.1, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = cover.moon
    ctx.lineWidth = Math.max(1, width * .055)
    for (let j = -1; j <= 1; j++) {
      ctx.beginPath()
      ctx.ellipse(x + j * width * .13, y, width * .21, width * .78, -.1, 0, TAU)
      ctx.stroke()
    }
    ctx.fillStyle = cover.bgTop
    ctx.fillRect(x - width * .23, y + width * .75, width * .46, width * .16)
  }
  ctx.globalAlpha = 1
}

function customCover(ctx: CanvasRenderingContext2D, track: TrackItem, cover: CoverArt) {
  const seed = artworkSeed([track.title, track.artist, cover.style].join('|'))
  const rng = random(seed)
  const wash = ctx.createLinearGradient(225, 0, 760, 1007)
  wash.addColorStop(0, cover.bgTop)
  wash.addColorStop(.67, cover.bgBottom)
  wash.addColorStop(1, cover.bgTop)
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, 1024, 1024)
  ctx.fillStyle = cover.text
  for (let i = 0; i < 230; i++) {
    ctx.globalAlpha = rng() * .68
    const size = .6 + rng() ** 3 * 3
    ctx.fillRect(rng() * 1024, rng() * 660, size, size)
  }
  ctx.globalAlpha = 1
  const x = cover.style === 'star-clock' ? 554 : 687
  const y = cover.style === 'sea-train' ? 450 : cover.style === 'star-clock' ? 347 : 305
  const r = cover.style === 'lantern-night' ? 99 : cover.style === 'star-clock' ? 118 : 149
  const disc = ctx.createRadialGradient(x-22, y-28, 10, x, y, r)
  disc.addColorStop(0, cover.moon)
  disc.addColorStop(1, cover.accent)
  ctx.globalAlpha = .91
  ctx.fillStyle = disc
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fill()
  ctx.globalAlpha = 1
  for (let band = 0; band < 3; band++) {
    const points: [number, number][] = Array.from({ length: 13 }, (_, i) => {
      const u = i / 12
      return [u * 1070 - 18, 521 + band * 59 + Math.sin(u * 9 + band * .72) * (53 - band * 8) + rng() * 47]
    })
    ctx.globalAlpha = band === 0 ? .39 : .71
    ridge(ctx, band % 2 ? cover.bgTop : cover.bgBottom, points)
  }
  ctx.globalAlpha = 1
  switch (cover.style) {
    case 'moon-branch': coverBranches(ctx, cover, rng); break
    case 'ink-town': coverTown(ctx, cover, rng); break
    case 'sea-train': coverRail(ctx, cover); break
    case 'star-clock': coverClock(ctx, cover, x, y); break
    case 'lantern-night': coverLanterns(ctx, cover, rng); break
    case 'snow-cabin': coverSnow(ctx, cover, rng); break
    case 'inferno': {
      // Blazing solar-ember eclipse ring + jagged volcanic crags + rising embers
      ctx.save()
      ctx.fillStyle = cover.bgTop
      ctx.beginPath()
      ctx.arc(x, y, r * 0.82, 0, TAU)
      ctx.fill()
      ctx.strokeStyle = cover.moon
      ctx.lineWidth = 10
      ctx.shadowColor = cover.accent
      ctx.shadowBlur = 32
      ctx.beginPath()
      ctx.arc(x, y, r * 0.90, 0, TAU)
      ctx.stroke()
      ctx.shadowBlur = 0
      // Jagged obsidian peaks
      ctx.fillStyle = '#0e090c'
      ctx.beginPath()
      ctx.moveTo(0, 760)
      for (const [px, py] of [[120, 620], [210, 680], [340, 490], [450, 640], [580, 430], [700, 610], [840, 470], [950, 600], [1024, 540], [1024, 760]]) {
        ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fill()
      // Molten veins & rising glowing sparks
      for (let i = 0; i < 140; i++) {
        const sx = 60 + rng() * 900
        const sy = 140 + rng() * 590
        const len = 6 + rng() * 24
        ctx.strokeStyle = i % 2 ? cover.moon : cover.accent
        ctx.globalAlpha = 0.35 + rng() * 0.6
        ctx.lineWidth = 1.5 + rng() * 3
        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.lineTo(sx + (rng() - 0.5) * 18, sy - len)
        ctx.stroke()
      }
      ctx.restore()
      break
    }
    case 'cyber-city': {
      ctx.save()
      for (let i = 0; i < 18; i++) {
        const bx = 55 + i * 52
        const bw = 28 + rng() * 26
        const bh = 160 + rng() * 310
        const by = 738 - bh
        ctx.fillStyle = i % 2 ? '#12152b' : '#1b1838'
        ctx.fillRect(bx, by, bw, bh)
        ctx.fillStyle = i % 3 === 0 ? cover.accent : cover.moon
        ctx.globalAlpha = 0.72
        for (let wy = by + 16; wy < 720; wy += 18) {
          if (rng() > 0.32) ctx.fillRect(bx + 5, wy, bw - 10, 6)
        }
        ctx.globalAlpha = 1
      }
      ctx.restore()
      break
    }
    case 'lighthouse': {
      ctx.save()
      // Sweeping golden lighthouse beam
      const beam = ctx.createLinearGradient(680, 390, 120, 260)
      beam.addColorStop(0, cover.moon + 'cc')
      beam.addColorStop(1, cover.moon + '00')
      ctx.fillStyle = beam
      ctx.beginPath()
      ctx.moveTo(688, 396)
      ctx.lineTo(100, 210)
      ctx.lineTo(100, 390)
      ctx.closePath()
      ctx.fill()
      // Tower silhouette
      ctx.fillStyle = '#142033'
      ctx.beginPath()
      ctx.moveTo(660, 740)
      ctx.lineTo(676, 415)
      ctx.lineTo(712, 415)
      ctx.lineTo(728, 740)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = cover.moon
      ctx.fillRect(678, 386, 32, 28)
      ctx.restore()
      break
    }
  }
  ctx.fillStyle = cover.bgTop + 'e8'
  ctx.fillRect(42, 735, 940, 247)
  paper(ctx, seed ^ 932)
  ctx.strokeStyle = cover.text
  ctx.globalAlpha = .72
  ctx.lineWidth = 2
  ctx.strokeRect(30, 30, 964, 964)
  ctx.globalAlpha = .37
  ctx.lineWidth = 1
  ctx.strokeRect(41, 41, 942, 942)
  ctx.globalAlpha = 1
  ctx.fillStyle = cover.text
  ctx.font = '600 20px Georgia, serif'
  ctx.fillText(track.roman, 73, 106, 640)
  ctx.font = '90px ' + mincho
  ctx.fillText(track.title, 70, 866, 798)
  ctx.fillStyle = cover.accent
  ctx.fillRect(73, 895, 877, 1)
  ctx.fillStyle = cover.text
  ctx.font = '28px ' + mincho
  ctx.fillText(track.artist, 73, 944, 420)
  ctx.font = '21px Georgia, serif'
  ctx.textAlign = 'right'
  ctx.fillText(track.subtitle, 950, 944, 386)
  seal(ctx, 915, 833, cover.sealText)
}

function dragonCover(ctx:CanvasRenderingContext2D) {
  const rng=random(782), sky=ctx.createRadialGradient(690,-60,5,660,10,1060)
  sky.addColorStop(0,'#64e1d9');sky.addColorStop(.44,'#086084');sky.addColorStop(1,'#040d28')
  ctx.fillStyle=sky;ctx.fillRect(0,0,1024,1024)
  for(let index=0;index<22;index++) {
    const start=380+rng()*690
    ctx.fillStyle='rgba(153,255,255,.042)';ctx.beginPath();ctx.moveTo(start,0);ctx.lineTo(start+42*rng(),0);ctx.lineTo(start-340,845);ctx.lineTo(start-550,845);ctx.fill()
  }
  for(let index=0;index<2300;index++) {
    ctx.fillStyle=index%3?'#b9ffff49':'#ffdb7c88';ctx.fillRect(rng()*1024,rng()*1024,rng()*3,2)
  }
  for(const [center,base,size] of [[324,756,.51],[900,726,.48],[593,829,1]]) {
    ctx.save();ctx.translate(center,base);ctx.scale(size,size)
    for(let tier=0;tier<3;tier++) {
      const span=266-tier*52,top=-tier*137-102
      ctx.fillStyle='#091932';ctx.fillRect(-span*.72,top,span*1.44,132)
      ctx.fillStyle='#ffb846'
      for(let index=-8;index<=8;index++) ctx.fillRect(index*span*.079-5,top+22,10,73)
      ctx.beginPath();ctx.moveTo(-span,top-39);ctx.quadraticCurveTo(-span*.59,top+19,0,top-147);ctx.quadraticCurveTo(span*.59,top+19,span,top-39);ctx.quadraticCurveTo(0,top+42,-span,top-39)
      ctx.fillStyle='#062037';ctx.fill();ctx.strokeStyle='#ffd57c';ctx.lineWidth=4;ctx.stroke()
    }
    ctx.restore()
  }
  ctx.fillStyle='#8a2726';ctx.fillRect(768,71,48,791);ctx.fillStyle='#f4bb58'
  for(const ypos of [70,84,116,772,800,815]) ctx.fillRect(763,ypos,58,9)
  for(let row=0;row<6;row++) for(let index=0;index<11;index++) {
    ctx.beginPath();ctx.arc(index*109+row%2*54,911+row*28,72,Math.PI,TAU);ctx.fillStyle='#061730';ctx.fill();ctx.strokeStyle='#eec16e88';ctx.lineWidth=2;ctx.stroke()
  }
  ctx.fillStyle='#ffdf9d';ctx.font='bold 121px KaiTi, STKaiti, '+mincho
  Array.from('東海龍宮').forEach((char,index)=>ctx.fillText(char,65,171+index*129))
  seal(ctx,133,635,'龍');ctx.font='23px Georgia';tracked(ctx,'DRAGON PALACE',66,959,32)
}

export function albumCanvas(track: TrackItem, cover?: CoverArt) {
  const cached = artCache.get(track)
  if (cached) return cached
  const { el, ctx } = canvas(2048)
  ctx.scale(2, 2)
  if (cover) customCover(ctx, track, cover)
  else if (track.id==='dragon-palace') dragonCover(ctx)
  else if (track.id === 'sakura') sakura(ctx, track)
  else if (track.id === 'jiangnan') jiangnan(ctx, track)
  else seaTrain(ctx, track)
  artCache.set(track, el)
  return el
}

export function albumTexture(track: TrackItem, cover?: CoverArt) {
  const el = albumCanvas(track, cover)
  const tex = texture(el)
  if (cover?.imageUrl) {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const ctx = el.getContext('2d')!
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      const size = el.width
      const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight)
      const dw = img.naturalWidth * scale
      const dh = img.naturalHeight * scale
      ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh)
      // Ultra-subtle vinyl jacket paper sheen & edge frame
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'
      ctx.lineWidth = 4
      ctx.strokeRect(18, 18, size - 36, size - 36)
      ctx.restore()
      tex.needsUpdate = true
    }
    img.src = cover.imageUrl
  }
  return tex
}

export function albumThumbnail(track: TrackItem, cover?: CoverArt) {
  if (cover?.imageUrl) return cover.imageUrl
  const { el, ctx } = canvas(96)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(albumCanvas(track, cover), 0, 0, 96, 96)
  return el.toDataURL('image/jpeg', .9)
}

export function labelTexture(track: TrackItem, color: string) {
  const { el, ctx } = canvas(512)
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 512, 512)
  const rng = random(118)
  ctx.strokeStyle = 'rgba(55,33,44,0.37)'
  for (const radius of [173, 181, 209, 222, 228, 249]) {
    ctx.beginPath()
    ctx.arc(256, 256, radius, 0, TAU)
    ctx.stroke()
  }
  for (let i = 0; i < 1100; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(52,29,41,0.10)' : 'rgba(255,247,209,0.16)'
    ctx.fillRect(rng() * 512, rng() * 512, rng() * 2, 1)
  }
  ctx.textAlign = 'center'
  ctx.fillStyle = '#29323d'
  ctx.font = '600 28px Georgia, serif'
  ctx.fillText(track.roman, 256, 174, 350)
  ctx.font = '47px ' + mincho
  ctx.fillText(track.title, 256, 327, 416)
  ctx.font = 'italic 22px Georgia, serif'
  ctx.fillText('Vinyl Worlds', 256, 370)
  for (let i = 0; i < 8; i++) {
    const angle = i * TAU / 8
    bloom(ctx, 256 + Math.cos(angle) * 207, 256 + Math.sin(angle) * 207, 12, angle, '#f4e9d7')
  }
  return texture(el)
}
