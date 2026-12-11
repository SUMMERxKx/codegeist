export type GraphPort = {
  countTeamsOfUser: (accountId: string) => Promise<number>
}
