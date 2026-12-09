import type { ApiMetadata } from './types'

export const CSHARP_KEYWORDS = [
  'abstract', 'as', 'async', 'await', 'base', 'bool', 'break', 'case', 'catch', 'class', 'const',
  'continue', 'default', 'delegate', 'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern',
  'false', 'finally', 'float', 'for', 'foreach', 'get', 'if', 'implicit', 'in', 'int', 'interface',
  'internal', 'is', 'lock', 'long', 'namespace', 'new', 'null', 'object', 'operator', 'out',
  'override', 'params', 'private', 'protected', 'public', 'readonly', 'ref', 'return', 'sealed',
  'set', 'static', 'string', 'struct', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var',
  'virtual', 'void', 'while', 'yield',
]

export interface CollectionCompletion {
  name: string
  detail: string
  snippet: string
  kind: 'property' | 'method'
}

/** Members offered after `.` on a list-like value. */
export const COLLECTION_COMPLETIONS: CollectionCompletion[] = [
  { name: 'Count', detail: 'int Count', snippet: 'Count', kind: 'property' },
  { name: 'Any', detail: 'bool Any(Func<T, bool> predicate)', snippet: 'Any(${1:predicate})', kind: 'method' },
  { name: 'All', detail: 'bool All(Func<T, bool> predicate)', snippet: 'All(${1:predicate})', kind: 'method' },
  { name: 'First', detail: 'T First()', snippet: 'First()', kind: 'method' },
  { name: 'FirstOrDefault', detail: 'T? FirstOrDefault()', snippet: 'FirstOrDefault()', kind: 'method' },
  { name: 'Last', detail: 'T Last()', snippet: 'Last()', kind: 'method' },
  { name: 'Where', detail: 'IEnumerable<T> Where(Func<T, bool> predicate)', snippet: 'Where(${1:predicate})', kind: 'method' },
  { name: 'Select', detail: 'IEnumerable<TResult> Select(Func<T, TResult> selector)', snippet: 'Select(${1:selector})', kind: 'method' },
  { name: 'OrderBy', detail: 'IOrderedEnumerable<T> OrderBy(Func<T, TKey> keySelector)', snippet: 'OrderBy(${1:keySelector})', kind: 'method' },
  { name: 'ToList', detail: 'List<T> ToList()', snippet: 'ToList()', kind: 'method' },
]

const BUILTIN_VARIABLES: Record<string, string> = {
  elevators: 'IReadOnlyList<IElevator>',
  Elevators: 'IReadOnlyList<IElevator>',
  floors: 'IReadOnlyList<IFloor>',
  Floors: 'IReadOnlyList<IFloor>',
  this: 'ElevatorControllerBase',
}

/** Removes comments and literals so declarations inside them are not treated as code. */
export function stripCommentsAndStrings(code: string): string {
  let result = ''
  let i = 0

  while (i < code.length) {
    const two = code.slice(i, i + 2)

    if (two === '//') {
      const end = code.indexOf('\n', i)
      i = end === -1 ? code.length : end
      result += ' '
      continue
    }

    if (two === '/*') {
      const end = code.indexOf('*/', i + 2)
      i = end === -1 ? code.length : end + 2
      result += ' '
      continue
    }

    if (code.startsWith('"""', i)) {
      const end = code.indexOf('"""', i + 3)
      i = end === -1 ? code.length : end + 3
      result += '""'
      continue
    }

    if (code[i] === '@' && code[i + 1] === '"') {
      i += 2
      while (i < code.length) {
        if (code[i] === '"' && code[i + 1] === '"') {
          i += 2
          continue
        }
        if (code[i] === '"') {
          i += 1
          break
        }
        i += 1
      }
      result += '""'
      continue
    }

    if (code[i] === '"') {
      i += 1
      while (i < code.length) {
        if (code[i] === '\\') {
          i += 2
          continue
        }
        if (code[i] === '"') {
          i += 1
          break
        }
        i += 1
      }
      result += '""'
      continue
    }

    if (code[i] === "'") {
      i += 1
      while (i < code.length) {
        if (code[i] === '\\') {
          i += 2
          continue
        }
        if (code[i] === "'") {
          i += 1
          break
        }
        i += 1
      }
      result += "''"
      continue
    }

    result += code[i]
    i += 1
  }

  return result
}

/** Names of methods already overridden in the editor, so the menu can disable them. */
export function collectOverriddenMethodNames(code: string): Set<string> {
  const names = new Set<string>()
  const pattern = /\boverride\s+[^;{}()]*?\b([A-Za-z_]\w*)\s*\(/g

  for (const match of stripCommentsAndStrings(code).matchAll(pattern)) {
    names.add(match[1])
  }

  return names
}

export function collectionElementType(typeName: string): string | null {
  const list = /^(?:I(?:ReadOnly)?List|IEnumerable|IOrderedEnumerable|List)<(.+)>$/.exec(typeName)
  if (list) {
    return list[1]
  }

  const array = /^(.+)\[\]$/.exec(typeName)
  return array ? array[1] : null
}

/** Best-effort map of local variables and parameters to API types. */
export function collectDeclaredVariables(code: string): Map<string, string> {
  const clean = stripCommentsAndStrings(code)
  const variables = new Map<string, string>()

  for (const match of clean.matchAll(/\bIReadOnlyList\s*<\s*([A-Za-z_]\w*)\s*>\s+([A-Za-z_]\w*)/g)) {
    variables.set(match[2], `IReadOnlyList<${match[1]}>`)
  }

  for (const match of clean.matchAll(/\bIList\s*<\s*([A-Za-z_]\w*)\s*>\s+([A-Za-z_]\w*)/g)) {
    variables.set(match[2], `IList<${match[1]}>`)
  }

  for (const match of clean.matchAll(/\b(IElevator|IFloor|IPassenger|ElevatorDirection)\s+([A-Za-z_]\w*)/g)) {
    variables.set(match[2], match[1])
  }

  for (const match of clean.matchAll(/\bvar\s+([A-Za-z_]\w*)\s*=\s*([^;\n]+)/g)) {
    const inferred = inferExpressionType(match[2], variables)
    if (inferred) {
      variables.set(match[1], inferred)
    }
  }

  for (const match of clean.matchAll(
    /\bforeach\s*\(\s*(?:(IElevator|IFloor|IPassenger|ElevatorDirection)\s+)?(?:var\s+)?([A-Za-z_]\w*)\s+in\s+([^)]+)\)/g,
  )) {
    const type = match[1] ?? elementTypeOfExpression(match[3], variables)
    if (type) {
      variables.set(match[2], type)
    }
  }

  return variables
}

function inferExpressionType(expression: string, variables: Map<string, string>): string | null {
  const value = expression.trim()

  if (/^(elevators|Elevators)\s*\[/.test(value)) {
    return 'IElevator'
  }
  if (/^(floors|Floors)\s*\[/.test(value)) {
    return 'IFloor'
  }
  if (/^(elevators|Elevators)$/.test(value)) {
    return 'IReadOnlyList<IElevator>'
  }
  if (/^(floors|Floors)$/.test(value)) {
    return 'IReadOnlyList<IFloor>'
  }
  if (/\.\s*(Passengers|WaitingPassengers)$/.test(value)) {
    return 'IReadOnlyList<IPassenger>'
  }
  if (/^[A-Za-z_]\w*$/.test(value)) {
    return variables.get(value) ?? null
  }

  return null
}

function elementTypeOfExpression(expression: string, variables: Map<string, string>): string | null {
  const value = expression.trim()

  if (/^(elevators|Elevators)$/.test(value)) {
    return 'IElevator'
  }
  if (/^(floors|Floors)$/.test(value)) {
    return 'IFloor'
  }
  if (/\.\s*(Passengers|WaitingPassengers)$/.test(value)) {
    return 'IPassenger'
  }

  const declared = variables.get(value)
  return declared ? collectionElementType(declared) : null
}

/** Resolves `elevator`, `elevators[0].Passengers` and similar chains to an API type name. */
export function resolveExpressionType(
  expression: string,
  variables: Map<string, string>,
  metadata: ApiMetadata,
): string | null {
  const tokens = expression.match(/[A-Za-z_]\w*|\[\s*\d+\s*\]/g)
  if (!tokens || !/^[A-Za-z_]\w*$/.test(tokens[0])) {
    return null
  }

  let type: string | null = variables.get(tokens[0]) ?? BUILTIN_VARIABLES[tokens[0]] ?? null
  for (let index = 1; index < tokens.length && type; index++) {
    const token = tokens[index]
    type = token.startsWith('[') ? collectionElementType(type) : memberType(type, token, metadata)
  }

  return type
}

function memberType(typeName: string, memberName: string, metadata: ApiMetadata): string | null {
  const element = collectionElementType(typeName)
  if (element) {
    switch (memberName) {
      case 'Count':
        return 'int'
      case 'First':
      case 'FirstOrDefault':
      case 'Last':
      case 'Single':
        return element
      case 'ToList':
        return `List<${element}>`
      case 'Where':
      case 'Select':
      case 'OrderBy':
      case 'OrderByDescending':
        return `IEnumerable<${element}>`
      default:
        return null
    }
  }

  const apiType = metadata.types.find((candidate) => candidate.name === typeName)
  return apiType?.members.find((member) => member.name === memberName)?.type ?? null
}
