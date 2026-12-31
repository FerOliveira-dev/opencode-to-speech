// Local capture runtime contract shared by the server and the Nemotron worker.
export interface CaptureRuntime {
  program: string
  args: string[]
  env?: Record<string, string>
  resident?: boolean
  revision?: string
}
