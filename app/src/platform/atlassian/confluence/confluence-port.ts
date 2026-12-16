import type { Paged } from '../paged'

export type ConfluenceSpace = {
  id: string
  key: string
  name: string
}

export type ConfluencePage = { id: string; title: string }

export type FoundPage = ConfluencePage & { storageBody: string }

export type CreatedPage = ConfluencePage & { url: string | null }

export type ContentType = 'page' | 'blogpost' | 'whiteboard' | 'database' | 'embed' | 'folder'

export type OwnedContent = {
  id: string
  type: ContentType
  title: string
  spaceKey: string | null
  path: string | null
}

export type OwnedSpace = ConfluenceSpace & { ownerAccountId: string | null }

export type NewPage = { spaceId: string; title: string; storageBody: string }

export type LivePage = {
  id: string
  title: string
  spaceId: string
  url: string | null
  status: string
  ownerId: string | null
  version: number
  storageBody: string
  canEdit: boolean
}

export type ConfluenceReadRef = { kind: 'content' | 'space'; id: string }

export type ConfluencePort = {
  readable: (refs: ConfluenceReadRef[]) => Promise<string[]>
  listSpaces: (limit: number) => Promise<ConfluenceSpace[]>
  findPages: (spaceId: string, title: string) => Promise<FoundPage[]>
  createPage: (page: NewPage) => Promise<CreatedPage>
  findContentOwnedBy: (
    accountId: string,
    cursor: string | null,
  ) => Promise<Paged<OwnedContent, string>>
  listSpaceOwners: (cursor: string | null) => Promise<Paged<OwnedSpace, string>>
  listSpacesBlockingApps: (cursor: string | null) => Promise<Paged<ConfluenceSpace, string>>
  listPageEditors: (pageId: string) => Promise<string[]>
  readPage: (pageId: string) => Promise<LivePage>
  changePageOwner: (page: LivePage, accountId: string, message: string) => Promise<void>
  writePageBody: (page: LivePage, storageBody: string, message: string) => Promise<void>
  readPageProperty: (pageId: string, key: string) => Promise<unknown>
  addPageProperty: (pageId: string, key: string, value: unknown) => Promise<void>
}
