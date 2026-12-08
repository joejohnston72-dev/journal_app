// The one Node API the tests use; avoids adding @types/node (CLAUDE.md rule 1).
declare module 'node:fs' {
  export function readFileSync(path: URL, encoding: 'utf8' | 'latin1'): string;
}
