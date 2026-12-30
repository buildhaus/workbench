/**
 * Test-only structural checker for the subset of JSON Schema used by
 * `.workbench/schemas/settings.json`. It is not a general validator: it supports
 * `type` (a single type or an array of types), `properties`, `required`,
 * `additionalProperties: false`, `enum`, `pattern`, `minimum`, `minLength`,
 * `minItems` and `items`, which is all the schema uses.
 */
type SchemaType = "object" | "array" | "string" | "integer" | "boolean" | "null"

export interface SchemaNode {
  type?: SchemaType | SchemaType[]
  properties?: Record<string, SchemaNode>
  required?: string[]
  additionalProperties?: boolean
  enum?: unknown[]
  pattern?: string
  minimum?: number
  minLength?: number
  minItems?: number
  items?: SchemaNode
  [key: string]: unknown
}

const TYPE_CHECKS: Record<SchemaType, (value: unknown) => boolean> = {
  object: (value) => typeof value === "object" && value !== null && !Array.isArray(value),
  array: (value) => Array.isArray(value),
  string: (value) => typeof value === "string",
  integer: (value) => Number.isInteger(value),
  boolean: (value) => typeof value === "boolean",
  null: (value) => value === null,
}

export function schemaErrors(value: unknown, schema: SchemaNode, path = "$"): string[] {
  if (schema.type && !matchesType(value, schema.type)) {
    return [`${path}: expected ${describeType(schema.type)}`]
  }

  const errors: string[] = []
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${path}: must be one of ${schema.enum.join(", ")}`)
  }
  if (schema.pattern && typeof value === "string" && !new RegExp(schema.pattern).test(value)) {
    errors.push(`${path}: does not match ${schema.pattern}`)
  }
  if (schema.minimum !== undefined && typeof value === "number" && value < schema.minimum) {
    errors.push(`${path}: must be >= ${schema.minimum}`)
  }
  if (schema.minLength !== undefined && typeof value === "string" && value.length < schema.minLength) {
    errors.push(`${path}: must have at least ${schema.minLength} characters`)
  }
  if (Array.isArray(value)) {
    errors.push(...arrayErrors(value, schema, path))
  } else if (typeof value === "object" && value !== null) {
    errors.push(...objectErrors(value as Record<string, unknown>, schema, path))
  }
  return errors
}

function matchesType(value: unknown, type: SchemaType | SchemaType[]): boolean {
  const types = Array.isArray(type) ? type : [type]
  return types.some((candidate) => TYPE_CHECKS[candidate](value))
}

function describeType(type: SchemaType | SchemaType[]): string {
  return Array.isArray(type) ? `one of ${type.join(", ")}` : type
}

function arrayErrors(value: unknown[], schema: SchemaNode, path: string): string[] {
  const errors: string[] = []
  if (schema.minItems !== undefined && value.length < schema.minItems) {
    errors.push(`${path}: must have at least ${schema.minItems} items`)
  }
  if (schema.items) {
    const items = schema.items
    value.forEach((item, index) => errors.push(...schemaErrors(item, items, `${path}[${index}]`)))
  }
  return errors
}

function objectErrors(value: Record<string, unknown>, schema: SchemaNode, path: string): string[] {
  const errors: string[] = []
  const properties = schema.properties ?? {}
  for (const key of schema.required ?? []) {
    if (!(key in value)) {
      errors.push(`${path}.${key}: is required`)
    }
  }
  for (const [key, child] of Object.entries(value)) {
    const childSchema = properties[key]
    if (childSchema) {
      errors.push(...schemaErrors(child, childSchema, `${path}.${key}`))
    } else if (schema.additionalProperties === false) {
      errors.push(`${path}.${key}: is not allowed`)
    }
  }
  return errors
}
