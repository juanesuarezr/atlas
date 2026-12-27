import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

/** Finds interface text in the source: anything inside t(...), notices, and message tuples such as ['Move to {time}', {...}]. */
export function interfaceStrings(root: string): Set<string> {
  const found = new Set<string>(), maps = new Set<string>()
  const files = ['web', 'domain'].flatMap((d) => readdirSync(join(root, 'src', d), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && f !== 'es.ts').map((f) => join(root, 'src', d, f)))
  const sources = files.map((file) => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS))
  // t(MODE[m]) means every value of MODE is interface text
  const lookups = (n: ts.Node, inside = false) => {
    if (inside && ts.isElementAccessExpression(n) && ts.isIdentifier(n.expression)) maps.add(n.expression.text)
    const call = ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 't'
    n.forEachChild((c) => lookups(c, inside || call))
  }
  sources.forEach((x) => lookups(x))
  for (const source of sources) {
    const literals = (n: ts.Node) => {
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
        const name = ts.isPropertyAssignment(n.parent) && n.parent.name === n, compared = ts.isBinaryExpression(n.parent) && /^[!=]==$/.test(n.parent.operatorToken.getText()), key = ts.isElementAccessExpression(n.parent)
        if (!name && !compared && !key && /[a-z]/i.test(n.text)) found.add(n.text)
      } else n.forEachChild(literals)
    }
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['t', 'say'].includes(n.expression.text) && n.arguments[0]) literals(n.arguments[0])
      if (ts.isArrayLiteralExpression(n) && n.elements.length && n.elements.length < 3 && ts.isStringLiteral(n.elements[0]) && /^(\{|[A-Z]).* /.test(n.elements[0].text) && !/^Noto/.test(n.elements[0].text)) found.add(n.elements[0].text)
      if (ts.isPropertyAssignment(n) && /^(msg|label|reason)$/.test(n.name.getText()) && ts.isArrayLiteralExpression(n.initializer)) { const f = n.initializer.elements[0]; if (f && ts.isStringLiteral(f)) found.add(f.text) }
      if (ts.isPropertyAssignment(n) && n.name.getText() === 'text' && ts.isStringLiteral(n.initializer)) found.add(n.initializer.text)
      if (ts.isVariableDeclaration(n) && maps.has(n.name.getText()) && n.initializer) literals(n.initializer)
      n.forEachChild(visit)
    }
    visit(source)
  }
  return found
}
