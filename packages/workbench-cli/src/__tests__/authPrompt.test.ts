import { describe, expect, test } from "bun:test"
import { EventEmitter } from "node:events"
import {
  INTERACTIVE_TTY_ERROR,
  promptSecret,
  promptSelection,
  type PromptInput,
  type PromptOutput,
} from "../auth/prompt.ts"
import { TYPESAFE_SERVICE } from "../auth/registry.ts"

class FakeTtyInput extends EventEmitter implements PromptInput {
  isTTY = true
  rawModes: boolean[] = []
  encoding?: string
  resumed = false
  paused = false
  pausedCount = 0

  setRawMode(mode: boolean): void {
    this.rawModes.push(mode)
  }

  setEncoding(encoding: BufferEncoding): void {
    this.encoding = encoding
  }

  resume(): void {
    this.resumed = true
  }

  pause(): void {
    this.paused = true
    this.pausedCount += 1
  }
}

function fakeOutput(): PromptOutput & { text: () => string } {
  let text = ""
  return {
    write: (chunk: string) => {
      text += chunk
      return true
    },
    text: () => text,
  }
}

function expectCleanup(input: FakeTtyInput): void {
  expect(input.rawModes).toEqual([true, false])
  expect(input.listenerCount("data")).toBe(0)
  expect(input.listenerCount("end")).toBe(0)
  expect(input.listenerCount("close")).toBe(0)
  expect(input.listenerCount("error")).toBe(0)
}

async function expectRejection(promise: Promise<unknown>, message: string): Promise<void> {
  try {
    await promise
  } catch (error) {
    expect((error as Error).message).toBe(message)
    return
  }
  throw new Error("Expected promise to reject")
}

describe("promptSecret", () => {
  test("resolves typed characters without echoing them", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const promise = promptSecret("API key: ", input, output)

    input.emit("data", "s3cr3t")
    input.emit("data", "\r")

    expect(await promise).toBe("s3cr3t")
    expect(output.text()).toContain("API key: ")
    expect(output.text()).not.toContain("s3cr3t")
    expect(input.encoding).toBe("utf8")
    expect(input.resumed).toBe(true)
    expectCleanup(input)
  })

  test("supports backspace editing without echo", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const promise = promptSecret("API key: ", input, output)

    input.emit("data", "abc")
    input.emit("data", "\u007f")
    input.emit("data", "d\r")

    expect(await promise).toBe("abd")
    expect(output.text()).not.toContain("abd")
    expectCleanup(input)
  })

  test("ignores escape sequences", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const promise = promptSecret("API key: ", input, output)

    input.emit("data", "\u001b[A")
    input.emit("data", "abc\r")

    expect(await promise).toBe("abc")
    expectCleanup(input)
  })

  test("returns null on Ctrl+C and restores the terminal", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const promise = promptSecret("API key: ", input, output)

    input.emit("data", "ab\u0003")

    expect(await promise).toBeNull()
    expectCleanup(input)
  })

  test("returns null on EOF", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const promise = promptSecret("API key: ", input, output)

    input.emit("data", "ab")
    input.emit("end")

    expect(await promise).toBeNull()
    expectCleanup(input)
  })

  test("returns null on stream close", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const promise = promptSecret("API key: ", input, output)

    input.emit("close")

    expect(await promise).toBeNull()
    expectCleanup(input)
  })

  test("returns null on stream error", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const promise = promptSecret("API key: ", input, output)

    input.emit("error", new Error("boom"))

    expect(await promise).toBeNull()
    expectCleanup(input)
  })

  test("refuses when stdin is not a TTY", async () => {
    const input = new FakeTtyInput()
    input.isTTY = false
    const output = fakeOutput()

    await expectRejection(promptSecret("API key: ", input, output), INTERACTIVE_TTY_ERROR)
    expect(input.rawModes).toEqual([])
    expect(output.text()).toBe("")
  })
})

describe("promptSelection", () => {
  test("lists numbered services and returns the selected one", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const services = [TYPESAFE_SERVICE]
    const promise = promptSelection("Select a service:", services, input, output)

    input.emit("data", "1\r")

    expect(await promise).toBe(TYPESAFE_SERVICE)
    expect(output.text()).toContain("Select a service:")
    expect(output.text()).toContain("1) TypeSafe")
    expect(output.text()).toContain("Selection: 1")
    expectCleanup(input)
  })

  test("rejects invalid selections and reprompts until a valid choice", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const services = [TYPESAFE_SERVICE]
    const promise = promptSelection("Select a service:", services, input, output)

    input.emit("data", "2\r")
    input.emit("data", "abc\r")
    input.emit("data", "1\r")

    expect(await promise).toBe(TYPESAFE_SERVICE)
    expect(output.text()).toContain("Invalid selection. Enter a number between 1 and 1.")
    expectCleanup(input)
  })

  test("supports backspace editing of the selection", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const promise = promptSelection("Select a service:", [TYPESAFE_SERVICE], input, output)

    input.emit("data", "12\u007f\r")

    expect(await promise).toBe(TYPESAFE_SERVICE)
    expectCleanup(input)
  })

  test("returns null on Ctrl+C", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const promise = promptSelection("Select a service:", [TYPESAFE_SERVICE], input, output)

    input.emit("data", "\u0003")

    expect(await promise).toBeNull()
    expectCleanup(input)
  })

  test("returns null on EOF", async () => {
    const input = new FakeTtyInput()
    const output = fakeOutput()
    const promise = promptSelection("Select a service:", [TYPESAFE_SERVICE], input, output)

    input.emit("end")

    expect(await promise).toBeNull()
    expectCleanup(input)
  })

  test("refuses when stdin is not a TTY", async () => {
    const input = new FakeTtyInput()
    input.isTTY = false
    const output = fakeOutput()

    await expectRejection(
      promptSelection("Select a service:", [TYPESAFE_SERVICE], input, output),
      INTERACTIVE_TTY_ERROR
    )
    expect(input.rawModes).toEqual([])
    expect(output.text()).toBe("")
  })
})
