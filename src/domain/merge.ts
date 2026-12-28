/** Three-way merge by id: what this tab changed wins, what another tab changed stays, and only a real deletion deletes.
 *  `lost` holds the other tab's copy when both changed the same one, so the caller can keep it. */
export function mergeById<T>(base: Record<string, T>, mine: Record<string, T>, disk: Record<string, T>): { merged: Record<string, T>; lost: Record<string, T> } {
  const merged: Record<string, T> = {}, lost: Record<string, T> = {}, same = (a: T | undefined, b: T | undefined) => a === b || JSON.stringify(a) === JSON.stringify(b)
  for (const id of new Set([...Object.keys(disk), ...Object.keys(mine)])) {
    const here = !same(mine[id], base[id]), there = !same(disk[id], base[id])
    // Deleted in one tab and edited in the other: the edit survives
    const keep = there && (!here || !mine[id]) ? disk[id] : here || !there ? mine[id] : undefined
    if (keep) merged[id] = same(keep, mine[id]) ? mine[id] : keep
    if (here && there && mine[id] && disk[id] && !same(mine[id], disk[id])) lost[id] = disk[id]
  }
  return { merged, lost }
}
