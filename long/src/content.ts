/** Every word on the page lives here. */
export interface Counts { timbers: number; tiles: number; lanterns: number; blossoms: number }

export const BRAND = {
  name: 'Lóng',
  kanji: '朧',
  mission: 'We look after old timber houses and keep a light on inside them.',
}

export const CAPTIONS: { title: string; body: (c: Counts | null) => string }[] = [
  { title: 'Old houses, kept lit', body: () => BRAND.mission },
  {
    title: 'It goes up piece by piece',
    body: (c) =>
      c
        ? `${c.timbers.toLocaleString('en')} timbers and stones, ${c.tiles.toLocaleString('en')} roof tiles. Scroll fast and the joints rattle.`
        : 'Scroll fast and the joints rattle.',
  },
  { title: 'Something under the ridge is breathing', body: () => 'Each crystal is a breath that froze on its way down. Plum blossoms got caught in it.' },
  { title: 'Two things the ice is keeping', body: () => 'Pick one to look closer.' },
  { title: 'Lóng', body: () => 'Eleven hundred years old and not one tooth. Say hello to the dragon.' },
]

/** Asked once, and only when the visitor's device has Reduce Motion on. */
export const MOTION = {
  title: 'Your device is set to reduce motion',
  body: 'This page flies a camera from scene to scene as you scroll. It can also just cut between them.',
  fly: 'Fly between scenes',
  cut: 'Cut between scenes',
}

export interface Keeper {
  no: string
  name: string
  kanji: string
  gloss: string
  summary: string
  facts: [string, string][]
}

export const KEEPERS: [Keeper, Keeper] = [
  {
    no: '01',
    name: 'Cáng',
    kanji: '藏',
    gloss: 'Storehouse',
    summary:
      'A drawing archive for houses that may not be here in ten years. Each one is measured joint by joint, then filed where anyone can open the drawings and build from them.',
    facts: [
      ['Keeps', 'Timber houses built before 1950'],
      ['How', 'Laser scan first, then every joint drawn by hand'],
      ['Who can use it', 'Anyone. The drawings are open'],
    ],
  },
  {
    no: '02',
    name: 'Dēng',
    kanji: '燈',
    gloss: 'Lantern',
    summary:
      'One lamp, wired into an empty house, that comes on at dusk. Neighbours take turns paying for it. A lit house gets visited, and a visited house gets repaired.',
    facts: [
      ['Keeps', 'Empty houses that still have a sound roof'],
      ['How', 'A single low-power lamp on a dusk sensor'],
      ['Who pays', 'Five households share each lamp'],
    ],
  },
]

/** Swap these for real profiles. */
export const SOCIALS: { label: string; href: string }[] = [
  { label: 'Instagram', href: 'https://www.instagram.com/' },
  { label: 'X', href: 'https://x.com/' },
  { label: 'YouTube', href: 'https://www.youtube.com/' },
]

export const DISCLAIMER = 'Concept site. Lóng, Cáng and Dēng are fictional.'
