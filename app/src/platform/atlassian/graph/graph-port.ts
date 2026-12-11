export type GraphPort = {
  listTeamsOf: (accountId: string) => Promise<string[]>
  listTeamMembers: (teamId: string) => Promise<string[]>
}
