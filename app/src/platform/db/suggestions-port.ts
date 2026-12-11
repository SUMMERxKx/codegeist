export type ReasonKind =
  'commented' | 'edited' | 'same_team' | 'leads_project' | 'active_in_project' | 'default_successor'

export type ReasonSource = 'jira' | 'confluence' | 'teamwork_graph' | 'handover'

export type Reason = {
  kind: ReasonKind
  source: ReasonSource
  points: number
  count: number
  place: string | null
}

export type Suggestion = { accountId: string; score: number; reasons: Reason[] }

export type SuggestionsByItem = Record<string, Suggestion[]>

export type SuggestionsPort = {
  replace: (handoverId: string, itemId: string, ranked: Suggestion[]) => Promise<void>
  listFor: (handoverId: string, itemIds: string[]) => Promise<SuggestionsByItem>
  leaders: (handoverId: string) => Promise<string[]>
}
