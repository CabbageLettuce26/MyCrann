import type { ChildRelation, Id, UnionStatus } from '../model/types'

export const CARD_WIDTH = 200
export const CARD_HEIGHT = 72

export type Point = [x: number, y: number]

/** A person card. x and y are its centre. */
export interface ChartNode {
  key: string
  /** Null for an unknown partner or parent. */
  personId: Id | null
  /** What to call the card when nobody is known. */
  unknown?: 'partner' | 'parents'
  x: number
  y: number
  isFocus: boolean
  /** 0 for the focus person, negative for ancestors. */
  generation: number
  /** Parents, or partners and children, that this chart leaves out. */
  hiddenAbove: boolean
  hiddenBelow: boolean
}

/** Lines only ever run straight across or straight down. */
export type ChartLine = { key: string; unionId: Id; points: Point[] } & (
  | { kind: 'couple'; status: UnionStatus }
  | { kind: 'child'; childId: Id; relation: ChildRelation }
)

export interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

export interface ChartLayout {
  nodes: ChartNode[]
  lines: ChartLine[]
  bounds: Bounds
}
