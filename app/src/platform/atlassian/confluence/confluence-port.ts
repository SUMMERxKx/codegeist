export type ConfluenceSpace = {
  id: string
  key: string
  name: string
}

export type ConfluencePage = { id: string; title: string }

export type NewPage = { spaceId: string; title: string; storageBody: string }

export type ConfluencePort = {
  listSpaces: (limit: number) => Promise<ConfluenceSpace[]>
  findPages: (spaceId: string, title: string) => Promise<ConfluencePage[]>
  createPage: (page: NewPage) => Promise<ConfluencePage>
}
