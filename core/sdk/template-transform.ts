import ts from "typescript"

export interface TransformResult {
  code: string
  changed: boolean
}

const MARKER = "@pulsar no-template"

const PRIMITIVE_TYPES: Readonly<Record<string, string>> = {
  Accordion: "accordion",
  AccordionSection: "accordionSection",
  Arrange: "arrange",
  Aurora: "shader",
  Avatar: "avatar",
  Badge: "badge",
  Box: "box",
  Button: "button",
  Canvas: "canvas",
  Card: "card",
  Checkbox: "checkbox",
  Chip: "chip",
  Column: "column",
  Container: "box",
  Divider: "divider",
  EmptyState: "column",
  Fab: "fab",
  For: "list",
  Grid: "grid",
  Header: "appBar",
  Icon: "icon",
  IconButton: "iconButton",
  Image: "image",
  Input: "textInput",
  KeepAlive: "box",
  Lightning: "shader",
  Menu: "menu",
  NavBar: "navBar",
  NavigationRail: "navRail",
  Neon: "neon",
  Orbit: "arrange",
  Page: "column",
  Pager: "pager",
  Popover: "popover",
  Progress: "progress",
  Qml: "qml",
  Radio: "radio",
  RadioGroup: "radioGroup",
  RangeSlider: "rangeSlider",
  Row: "row",
  Scroll: "scroll",
  SearchField: "searchField",
  Segmented: "segmented",
  Select: "select",
  Shader: "shader",
  Sheet: "sheet",
  Skeleton: "skeleton",
  Slider: "slider",
  Snackbar: "snackbar",
  Spacer: "spacer",
  Spinner: "spinner",
  Stack: "stack",
  Switch: "switch",
  Tabs: "tabs",
  Text: "text",
  TextArea: "textArea",
  Toolbar: "box",
  Video: "video",
  VirtualList: "virtualList",
  Wave: "shader",
  Wrap: "wrap",
  Zoomable: "zoomable",
}

type FixedValue = string | number | boolean | null

type TreeCandidate = ts.CallExpression | ts.JsxElement | ts.JsxSelfClosingElement

interface TreeInfo {
  type: string
  local: string
}

interface SlotBinding {
  kind: "prop" | "event" | "children" | "spread"
  node: number
  key?: string
  name?: string
  index: number
}

interface ChildPart {
  kind: "node" | "slot"
  index: number
}

interface NodeSpec {
  type: string
  parent: number
  fixed: Map<string, FixedValue>
  bindings: SlotBinding[]
  childParts: ChildPart[]
  factory: string
}

interface TemplateSpec {
  id: number
  nodes: NodeSpec[]
  values: ts.Expression[]
}

const NO_LITERAL: unique symbol = Symbol("no-literal")

const scriptKindOf = (file: string): ts.ScriptKind => {
  if (file.endsWith(".tsx")) return ts.ScriptKind.TSX
  if (file.endsWith(".jsx")) return ts.ScriptKind.JSX
  if (file.endsWith(".js") || file.endsWith(".mjs") || file.endsWith(".cjs")) return ts.ScriptKind.JS

  return ts.ScriptKind.TS
}

const isTreeCandidate = (node: ts.Node): node is TreeCandidate => {
  return ts.isCallExpression(node) || ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)
}

const unwrapParens = (node: ts.Node): ts.Node => {
  let current = node

  while (ts.isParenthesizedExpression(current)) current = current.expression

  return current
}

const unwrapValue = (expression: ts.Expression): ts.Expression => {
  let current = expression

  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isTypeAssertionExpression(current)
  ) {
    current = current.expression
  }

  return current
}

const literalValue = (expression: ts.Expression): FixedValue | typeof NO_LITERAL => {
  const node = unwrapValue(expression)

  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isNumericLiteral(node)) return Number(node.text)
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false
  if (node.kind === ts.SyntaxKind.NullKeyword) return null
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  ) {
    return -Number(node.operand.text)
  }

  return NO_LITERAL
}

const isEventKey = (key: string): boolean => {
  return /^on[A-Z]/.test(key)
}

const eventName = (key: string): string => {
  const rest = key.slice(2)

  return rest.charAt(0).toLowerCase() + rest.slice(1)
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: "\u00a0",
  quot: '"',
}

const decodeEntities = (text: string): string => {
  return text.replace(
    /&(#(\d+)|#x([\da-fA-F]+)|(\w+));/g,
    (
      match: string,
      _all: string,
      decimal: string | undefined,
      hex: string | undefined,
      word: string | undefined,
    ): string => {
      if (decimal !== undefined || hex !== undefined) {
        const codePoint = decimal !== undefined ? Number(decimal) : parseInt(hex ?? "", 16)

        if (!Number.isFinite(codePoint) || codePoint < 0 || codePoint > 0x10ffff) return match

        return String.fromCodePoint(codePoint)
      }

      return word === undefined ? match : (NAMED_ENTITIES[word] ?? match)
    },
  )
}

const cleanJsxText = (text: string): string => {
  const lines = text.split(/\r\n|\n|\r/)

  let lastNonEmptyLine = 0

  for (let index = 0; index < lines.length; index++) {
    if (/[^ \t]/.test(lines[index] ?? "")) lastNonEmptyLine = index
  }

  let result = ""

  for (let index = 0; index < lines.length; index++) {
    const isFirstLine = index === 0
    const isLastLine = index === lines.length - 1
    const isLastNonEmptyLine = index === lastNonEmptyLine

    let line = (lines[index] ?? "").replace(/\t/g, " ")

    if (!isFirstLine) line = line.replace(/^ +/, "")
    if (!isLastLine) line = line.replace(/ +$/, "")
    if (!line) continue
    if (!isLastNonEmptyLine) line += " "

    result += line
  }

  return result
}

const createChecker = (sourceFile: ts.SourceFile, fileName: string): ts.TypeChecker => {
  const isRoot = (name: string): boolean => name === fileName

  const host: ts.CompilerHost = {
    getSourceFile: (name) => (isRoot(name) ? sourceFile : undefined),
    getDefaultLibFileName: () => "lib.d.ts",
    writeFile: () => {},
    getCurrentDirectory: () => ts.sys.getCurrentDirectory(),
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
    fileExists: isRoot,
    readFile: () => undefined,
  }

  const program = ts.createProgram(
    [fileName],
    {
      noLib: true,
      noResolve: true,
      allowJs: true,
      jsx: ts.JsxEmit.Preserve,
      target: ts.ScriptTarget.Latest,
      module: ts.ModuleKind.ESNext,
    },
    host,
  )

  return program.getTypeChecker()
}

const createAnalyzer = (sourceFile: ts.SourceFile, checker: ts.TypeChecker) => {
  const factory = ts.factory
  const sourceText = sourceFile.text
  const templates: TemplateSpec[] = []

  let context: ts.TransformationContext | undefined = undefined
  let nextTemplateID = 1

  const primitiveOf = (identifier: ts.Identifier): TreeInfo | null => {
    const symbol = checker.getSymbolAtLocation(identifier)
    const declaration = symbol?.declarations?.[0]

    if (!declaration || !ts.isImportSpecifier(declaration)) return null
    if (declaration.isTypeOnly || declaration.parent.parent.isTypeOnly) return null

    const importDeclaration = declaration.parent.parent.parent

    if (!ts.isImportDeclaration(importDeclaration)) return null
    if (!ts.isStringLiteral(importDeclaration.moduleSpecifier)) return null
    if (importDeclaration.moduleSpecifier.text !== "pulsar") return null

    const imported = (declaration.propertyName ?? declaration.name).text
    const type = PRIMITIVE_TYPES[imported]

    if (type === undefined) return null

    return { type, local: identifier.text }
  }

  const treeOf = (node: TreeCandidate): TreeInfo | null => {
    if (ts.isCallExpression(node)) {
      if (!ts.isIdentifier(node.expression)) return null

      return primitiveOf(node.expression)
    }

    const tagName = ts.isJsxElement(node) ? node.openingElement.tagName : node.tagName

    if (!ts.isIdentifier(tagName)) return null

    return primitiveOf(tagName)
  }

  const hasOptOut = (node: ts.Node): boolean => {
    if (node.pos < 0) return false

    const leading = ts.getLeadingCommentRanges(sourceText, node.pos) ?? []

    for (const range of leading) {
      if (!sourceText.slice(range.pos, range.end).includes(MARKER)) continue

      const lineStart = sourceText.lastIndexOf("\n", range.pos - 1) + 1

      if (sourceText.slice(lineStart, range.pos).trim() === "") return true
    }

    const trailing = ts.getTrailingCommentRanges(sourceText, node.end) ?? []

    return trailing.some((range) => sourceText.slice(range.pos, range.end).includes(MARKER))
  }

  const fileOptOut = (): boolean => {
    const ranges = ts.getLeadingCommentRanges(sourceText, 0) ?? []

    return ranges.some((range) => sourceText.slice(range.pos, range.end).includes(MARKER))
  }

  const addSlot = (
    template: TemplateSpec,
    spec: NodeSpec,
    binding: (index: number) => SlotBinding,
    value: ts.Expression,
  ): number => {
    const index = template.values.length

    template.values.push(value)
    spec.bindings.push(binding(index))

    return index
  }

  const hasPropBinding = (spec: NodeSpec, key: string): boolean => {
    return spec.bindings.some((binding) => binding.kind === "prop" && binding.key === key)
  }

  const addPropOrEvent = (
    key: string,
    value: ts.Expression,
    nodeIndex: number,
    spec: NodeSpec,
    template: TemplateSpec,
  ): void => {
    if (isEventKey(key)) {
      addSlot(
        template,
        spec,
        (index) => ({ kind: "event", node: nodeIndex, name: eventName(key), index }),
        visitExpression(value),
      )

      return
    }

    const literal = literalValue(value)

    if (literal !== NO_LITERAL && !hasPropBinding(spec, key)) {
      spec.fixed.set(key, literal)

      return
    }

    addSlot(template, spec, (index) => ({ kind: "prop", node: nodeIndex, key, index }), visitExpression(value))
  }

  const addSpread = (value: ts.Expression, nodeIndex: number, spec: NodeSpec, template: TemplateSpec): void => {
    addSlot(template, spec, (index) => ({ kind: "spread", node: nodeIndex, index }), visitExpression(value))
  }

  const addOptions = (options: ts.Expression, nodeIndex: number, spec: NodeSpec, template: TemplateSpec): void => {
    if (!ts.isObjectLiteralExpression(options) || !options.properties.every(isPlainMember)) {
      addSpread(options, nodeIndex, spec, template)

      return
    }

    for (const member of options.properties) {
      if (ts.isSpreadAssignment(member)) {
        addSpread(member.expression, nodeIndex, spec, template)
        continue
      }

      if (ts.isShorthandPropertyAssignment(member)) {
        addPropOrEvent(member.name.text, member.name, nodeIndex, spec, template)
        continue
      }

      if (!ts.isPropertyAssignment(member)) continue

      const key = memberKey(member)

      if (key === null) continue

      addPropOrEvent(key, member.initializer, nodeIndex, spec, template)
    }
  }

  const addChild = (child: ts.Node, parentIndex: number, spec: NodeSpec, template: TemplateSpec): void => {
    const inner = unwrapParens(child)

    if (!hasOptOut(child) && isTreeCandidate(inner)) {
      const tree = treeOf(inner)

      if (tree) {
        const index = addNode(inner, parentIndex, template, tree)

        spec.childParts.push({ kind: "node", index })

        return
      }
    }

    const value = visit(child) as ts.Expression

    addSlot(template, spec, (index) => ({ kind: "children", node: parentIndex, index }), value)
  }

  const addJsxChild = (child: ts.JsxChild, parentIndex: number, spec: NodeSpec, template: TemplateSpec): void => {
    if (ts.isJsxText(child)) {
      const text = decodeEntities(cleanJsxText(child.text))

      if (text) {
        addSlot(
          template,
          spec,
          (index) => ({ kind: "children", node: parentIndex, index }),
          factory.createStringLiteral(text),
        )
      }

      return
    }

    if (ts.isJsxExpression(child)) {
      if (!child.expression) return

      addChild(child.expression, parentIndex, spec, template)

      return
    }

    addChild(child, parentIndex, spec, template)
  }

  const addJsxParts = (
    jsx: ts.JsxElement | ts.JsxSelfClosingElement,
    nodeIndex: number,
    spec: NodeSpec,
    template: TemplateSpec,
  ): void => {
    const attributes = ts.isJsxElement(jsx) ? jsx.openingElement.attributes : jsx.attributes

    for (const attribute of attributes.properties) {
      if (ts.isJsxSpreadAttribute(attribute)) {
        addSpread(attribute.expression, nodeIndex, spec, template)
        continue
      }

      const key = attributeKey(attribute.name)
      const initializer = attribute.initializer

      if (!initializer) {
        addPropOrEvent(key, factory.createTrue(), nodeIndex, spec, template)
        continue
      }

      if (ts.isStringLiteral(initializer)) {
        addPropOrEvent(key, factory.createStringLiteral(decodeEntities(initializer.text)), nodeIndex, spec, template)
        continue
      }

      if (!ts.isJsxExpression(initializer)) continue

      const expression = initializer.expression

      if (!expression) continue

      addPropOrEvent(key, expression, nodeIndex, spec, template)
    }

    if (!ts.isJsxElement(jsx)) return

    for (const child of jsx.children) addJsxChild(child, nodeIndex, spec, template)
  }

  const addCallParts = (call: ts.CallExpression, nodeIndex: number, spec: NodeSpec, template: TemplateSpec): void => {
    const [options, ...children] = call.arguments

    if (options) addOptions(options, nodeIndex, spec, template)

    for (const child of children) addChild(child, nodeIndex, spec, template)
  }

  const addNode = (node: TreeCandidate, parent: number, template: TemplateSpec, tree: TreeInfo): number => {
    const index = template.nodes.length

    const spec: NodeSpec = {
      type: tree.type,
      parent,
      fixed: new Map(),
      bindings: [],
      childParts: [],
      factory: tree.local,
    }

    template.nodes.push(spec)

    if (ts.isCallExpression(node)) addCallParts(node, index, spec, template)
    else addJsxParts(node, index, spec, template)

    return index
  }

  const renderCall = (template: TemplateSpec): ts.CallExpression => {
    return factory.createCallExpression(factory.createIdentifier("__render"), undefined, [
      factory.createIdentifier(`__T${template.id}`),
      factory.createArrayLiteralExpression(template.values),
    ])
  }

  const build = (node: TreeCandidate, tree: TreeInfo): ts.Expression => {
    const template: TemplateSpec = { id: nextTemplateID, nodes: [], values: [] }

    nextTemplateID++
    templates.push(template)
    addNode(node, -1, template, tree)

    return renderCall(template)
  }

  const wrapForJsxParent = (node: ts.Node, replacement: ts.Expression): ts.Expression => {
    const parent = node.parent

    if (parent && (ts.isJsxElement(parent) || ts.isJsxFragment(parent))) {
      return factory.createJsxExpression(undefined, replacement)
    }

    return replacement
  }

  const visit = (node: ts.Node): ts.Node => {
    if (hasOptOut(node)) return node

    if (isTreeCandidate(node)) {
      const tree = treeOf(node)

      if (tree) return wrapForJsxParent(node, build(node, tree))
    }

    if (!context) return node

    return ts.visitEachChild(node, visit, context)
  }

  const visitExpression = (expression: ts.Expression): ts.Expression => {
    return visit(expression) as ts.Expression
  }

  const transformFile = (): { transformed: ts.SourceFile; templates: TemplateSpec[] } => {
    if (fileOptOut()) return { transformed: sourceFile, templates: [] }

    const result = ts.transform(sourceFile, [
      (transformation) => {
        context = transformation

        return (node: ts.SourceFile): ts.SourceFile => {
          const visited = visit(node)

          return ts.isSourceFile(visited) ? visited : node
        }
      },
    ])

    const transformed = result.transformed[0] as ts.SourceFile

    result.dispose()

    return { transformed, templates }
  }

  return { transformFile }
}

const isPlainMember = (member: ts.ObjectLiteralElementLike): boolean => {
  if (ts.isSpreadAssignment(member) || ts.isShorthandPropertyAssignment(member)) return true
  if (!ts.isPropertyAssignment(member)) return false

  return memberKey(member) !== null
}

const memberKey = (member: ts.PropertyAssignment): string | null => {
  const name = member.name

  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text

  return null
}

const attributeKey = (name: ts.JsxAttributeName): string => {
  if (ts.isIdentifier(name)) return name.text

  return `${name.namespace.text}:${name.name.text}`
}

const propertyKey = (key: string): ts.PropertyName => {
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) return ts.factory.createIdentifier(key)

  return ts.factory.createStringLiteral(key)
}

const numberExpression = (value: number): ts.Expression => {
  if (value < 0) {
    return ts.factory.createPrefixUnaryExpression(
      ts.SyntaxKind.MinusToken,
      ts.factory.createNumericLiteral(String(-value)),
    )
  }

  return ts.factory.createNumericLiteral(String(value))
}

const literalExpression = (value: FixedValue): ts.Expression => {
  if (value === null) return ts.factory.createNull()
  if (typeof value === "string") return ts.factory.createStringLiteral(value)
  if (typeof value === "number") return numberExpression(value)

  return value ? ts.factory.createTrue() : ts.factory.createFalse()
}

const bindingExpression = (binding: SlotBinding): ts.Expression => {
  const factory = ts.factory
  const properties: ts.ObjectLiteralElementLike[] = [
    factory.createPropertyAssignment("kind", factory.createStringLiteral(binding.kind)),
    factory.createPropertyAssignment("node", numberExpression(binding.node)),
  ]

  if (binding.kind === "prop") {
    properties.push(factory.createPropertyAssignment("key", factory.createStringLiteral(binding.key ?? "")))
  }

  if (binding.kind === "event") {
    properties.push(factory.createPropertyAssignment("name", factory.createStringLiteral(binding.name ?? "")))
  }

  properties.push(factory.createPropertyAssignment("index", numberExpression(binding.index)))

  return factory.createObjectLiteralExpression(properties, false)
}

const childPartExpression = (part: ChildPart): ts.Expression => {
  const factory = ts.factory

  return factory.createObjectLiteralExpression(
    [
      factory.createPropertyAssignment("kind", factory.createStringLiteral(part.kind)),
      factory.createPropertyAssignment("index", numberExpression(part.index)),
    ],
    false,
  )
}

const nodeSpecExpression = (spec: NodeSpec): ts.Expression => {
  const factory = ts.factory
  const fixed = factory.createObjectLiteralExpression(
    [...spec.fixed].map(([key, value]) => factory.createPropertyAssignment(propertyKey(key), literalExpression(value))),
    spec.fixed.size > 1,
  )

  const bindings = spec.bindings.map(bindingExpression)
  const childParts = spec.childParts.map(childPartExpression)

  return factory.createObjectLiteralExpression(
    [
      factory.createPropertyAssignment("type", factory.createStringLiteral(spec.type)),
      factory.createPropertyAssignment("parent", numberExpression(spec.parent)),
      factory.createPropertyAssignment("fixed", fixed),
      factory.createPropertyAssignment("bindings", factory.createArrayLiteralExpression(bindings, bindings.length > 1)),
      factory.createPropertyAssignment(
        "childParts",
        factory.createArrayLiteralExpression(childParts, childParts.length > 1),
      ),
      factory.createPropertyAssignment("factory", factory.createIdentifier(spec.factory)),
    ],
    true,
  )
}

const templateStatement = (template: TemplateSpec): ts.Statement => {
  const factory = ts.factory
  const descriptor = factory.createObjectLiteralExpression(
    [
      factory.createPropertyAssignment(
        "nodes",
        factory.createArrayLiteralExpression(template.nodes.map(nodeSpecExpression), true),
      ),
      factory.createPropertyAssignment("size", numberExpression(template.values.length)),
    ],
    true,
  )

  return factory.createVariableStatement(
    undefined,
    factory.createVariableDeclarationList(
      [
        factory.createVariableDeclaration(
          factory.createIdentifier(`__T${template.id}`),
          undefined,
          undefined,
          factory.createCallExpression(factory.createIdentifier("__template"), undefined, [descriptor]),
        ),
      ],
      ts.NodeFlags.Const,
    ),
  )
}

const runtimeImport = (): ts.Statement => {
  const factory = ts.factory

  return factory.createImportDeclaration(
    undefined,
    factory.createImportClause(
      false,
      undefined,
      factory.createNamedImports([
        factory.createImportSpecifier(false, undefined, factory.createIdentifier("__template")),
        factory.createImportSpecifier(false, undefined, factory.createIdentifier("__render")),
      ]),
    ),
    factory.createStringLiteral("pulsar/runtime"),
    undefined,
  )
}

const isDirective = (statement: ts.Statement): boolean => {
  return ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression)
}

const insertionPoint = (statements: readonly ts.Statement[]): number => {
  let index = 0

  while (index < statements.length && isDirective(statements[index] as ts.Statement)) index++
  while (index < statements.length && ts.isImportDeclaration(statements[index] as ts.Statement)) index++

  return index
}

export const transform = (source: string, file: string): TransformResult => {
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, scriptKindOf(file))
  const checker = createChecker(sourceFile, file)
  const analyzer = createAnalyzer(sourceFile, checker)
  const { transformed, templates } = analyzer.transformFile()

  if (templates.length === 0) return { code: source, changed: false }

  const statements = [...transformed.statements]
  const at = insertionPoint(statements)
  const updated = ts.factory.updateSourceFile(transformed, [
    ...statements.slice(0, at),
    runtimeImport(),
    ...templates.map(templateStatement),
    ...statements.slice(at),
  ])
  const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed })

  return { code: printer.printFile(updated), changed: true }
}
