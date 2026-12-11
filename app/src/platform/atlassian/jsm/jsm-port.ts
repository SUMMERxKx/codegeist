export type ServiceDesk = {
  id: string
  projectKey: string
  projectName: string
}

export type JsmPort = {
  listServiceDesks: (max: number) => Promise<ServiceDesk[]>
}
