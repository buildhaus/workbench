import { describe, expect, test } from "bun:test"
import { extractRepoName } from "../utils/repo.ts"

describe("extractRepoName", () => {
  test.each([
    ["https://github.com/org/api", "api"],
    ["https://github.com/org/api.git", "api"],
    ["https://github.com/org/api/", "api"],
    ["git@github.com:org/api.git", "api"],
    ["C:\\Users\\dev\\api", "api"],
    ["C:\\Users\\dev\\api.git\\", "api"],
  ])("%s", (url, name) => {
    expect(extractRepoName(url)).toBe(name)
  })
})
