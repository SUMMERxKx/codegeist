export type ConfluenceSpace = {
  id: string
  key: string
  name: string
}

export type ConfluencePort = {
  listSpaces: (limit: number) => Promise<ConfluenceSpace[]>
}
