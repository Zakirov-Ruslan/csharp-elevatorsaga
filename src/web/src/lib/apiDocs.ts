import type { ApiEnum, ApiMember, ApiParameter, ApiType } from './types'

function parameterLines(parameters: ApiParameter[] | undefined): string {
  return (parameters ?? [])
    .filter((parameter) => parameter.description)
    .map((parameter) => `- \`${parameter.name}\` — ${parameter.description}`)
    .join('\n')
}

export function codeBlock(code: string): string {
  return `\`\`\`csharp\n${code}\n\`\`\``
}

export function memberMarkdown(member: ApiMember): string {
  const blocks = [codeBlock(member.signature)]
  if (member.summary) {
    blocks.push(member.summary)
  }

  const parameters = parameterLines(member.parameters)
  if (parameters) {
    blocks.push(parameters)
  }

  return blocks.join('\n\n')
}

export function typeMarkdown(type: ApiType): string {
  const blocks = [codeBlock(`${type.kind} ${type.name}`)]
  if (type.summary) {
    blocks.push(type.summary)
  }

  return blocks.join('\n\n')
}

export function enumMarkdown(enumInfo: ApiEnum): string {
  const blocks = [codeBlock(`enum ${enumInfo.name}`)]
  if (enumInfo.summary) {
    blocks.push(enumInfo.summary)
  }

  return blocks.join('\n\n')
}

export interface DocumentationValue {
  value: string
  isTrusted: false
}

function documentation(blocks: string[]): DocumentationValue | undefined {
  return blocks.length > 0 ? { value: blocks.join('\n\n'), isTrusted: false } : undefined
}

/** Completion docs: the signature is already shown as the item detail, so only prose here. */
export function memberDocumentation(member: ApiMember): DocumentationValue | undefined {
  const blocks: string[] = []
  if (member.summary) {
    blocks.push(member.summary)
  }

  const parameters = parameterLines(member.parameters)
  if (parameters) {
    blocks.push(parameters)
  }

  return documentation(blocks)
}

export function typeDocumentation(type: ApiType): DocumentationValue | undefined {
  return documentation(type.summary ? [type.summary] : [])
}

export function enumDocumentation(enumInfo: ApiEnum): DocumentationValue | undefined {
  return documentation(enumInfo.summary ? [enumInfo.summary] : [])
}
