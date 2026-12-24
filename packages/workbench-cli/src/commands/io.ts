import type { OutputStream } from "crustjs"

export interface CommandIO {
  stdout: OutputStream
  stderr: OutputStream
}
