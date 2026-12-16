export const inBatches = async <Value>(
  ids: string[],
  size: number,
  read: (batch: string[]) => Promise<Value[]>,
): Promise<Value[]> => {
  const unique = [...new Set(ids)]
  const batches = Array.from({ length: Math.ceil(unique.length / size) }, (_, index) =>
    unique.slice(index * size, (index + 1) * size),
  )
  return (await Promise.all(batches.map(read))).flat()
}
