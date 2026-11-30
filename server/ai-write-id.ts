// This marker exists only on Request objects created by the assistant dispatcher.
const proposalIds = new WeakMap<Request, string>()

export function markProposalWrite(request: Request, id: string) {
  proposalIds.set(request, id)
  return request
}

export function writeId(request: Request) {
  return proposalIds.get(request) ?? crypto.randomUUID()
}
