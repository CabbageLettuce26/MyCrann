import type { PathStep } from '../kinship/relationship'
import type { Id, Tree } from '../model/types'
import { CARD_HEIGHT, CARD_WIDTH, type ChartLayout, type ChartLine, type ChartNode, type Point } from './types'

const COLUMN = CARD_WIDTH + 40
const ROW = CARD_HEIGHT + 60

/** Draws the people linking two others: up one side to a shared ancestor and down the other. */
export function layoutPath(tree: Tree, path: PathStep[]): ChartLayout {
  const nodes: ChartNode[] = []
  const lines: ChartLine[] = []
  const place = (personId: Id, column: number, row: number, isEnd: boolean) => {
    nodes.push({
      key: `${personId}#${nodes.length}`,
      personId,
      x: column * COLUMN,
      y: row * ROW,
      isFocus: isEnd,
      generation: row,
      hiddenAbove: false,
      hiddenBelow: false
    })
  }

  let [column, row] = [0, 0]
  const spots: { x: number; y: number }[] = []
  path.forEach((step, index) => {
    const before = path[index - 1]?.step
    const next = path[index + 1]?.step
    // Each change of direction starts a new column.
    if (step.step === 'partner' || (step.step === 'child' && before === 'parent') || (step.step === 'parent' && before === 'child')) column++
    if (step.step === 'parent') row--
    if (step.step === 'child') row++
    // A lone shared ancestor stands in the middle, over both lines.
    const turning = step.step === 'parent' && next === 'child'
    const at = turning && !step.alsoId ? column + 0.5 : column
    place(step.personId, at, row, index === 0 || index === path.length - 1)
    spots.push({ x: at * COLUMN, y: row * ROW })
    if (turning && step.alsoId) place(step.alsoId, column + 1, row, false)
  })

  const couples = new Map<Id, Point>()
  const joinCouple = (unionId: Id, leftX: number, y: number) => {
    couples.set(unionId, [leftX + COLUMN / 2, y])
    lines.push({
      kind: 'couple',
      key: `couple-${lines.length}`,
      unionId,
      status: tree.unions[unionId]?.status ?? 'unknown',
      points: [
        [leftX + CARD_WIDTH / 2, y],
        [leftX + COLUMN - CARD_WIDTH / 2, y]
      ]
    })
  }
  path.forEach((step, index) => {
    if (step.alsoId && step.unionId) joinCouple(step.unionId, spots[index]!.x, spots[index]!.y)
    if (step.step === 'partner' && step.unionId) joinCouple(step.unionId, spots[index - 1]!.x, spots[index]!.y)
  })
  path.forEach((step, index) => {
    if (!step.unionId || (step.step !== 'parent' && step.step !== 'child')) return
    const [parent, child] = step.step === 'parent' ? [index, index - 1] : [index - 1, index]
    const from = couples.get(step.unionId) ?? [spots[parent]!.x, spots[parent]!.y + CARD_HEIGHT / 2]
    const to = spots[child]!
    const childId = path[child]!.personId
    const top = to.y - CARD_HEIGHT / 2
    const points: Point[] = [from, [from[0], top - 30], [to.x, top - 30], [to.x, top]]
    lines.push({
      kind: 'child',
      key: `child-${lines.length}`,
      unionId: step.unionId,
      childId,
      relation: tree.unions[step.unionId]?.children.find((c) => c.personId === childId)?.relation ?? 'unknown',
      points: from[0] === to.x ? [from, [to.x, top]] : points
    })
  })

  const xs = nodes.map((n) => n.x)
  const ys = nodes.map((n) => n.y)
  return {
    nodes,
    lines,
    bounds: {
      left: Math.min(...xs) - CARD_WIDTH / 2,
      right: Math.max(...xs) + CARD_WIDTH / 2,
      top: Math.min(...ys) - CARD_HEIGHT / 2,
      bottom: Math.max(...ys) + CARD_HEIGHT / 2
    }
  }
}
