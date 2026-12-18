import { describe, expect, test } from "bun:test"
import { transform } from "./template-transform.ts"

interface Golden {
  name: string
  file: string
  source: string
  expected: string
}

const GOLDENS: Golden[] = [
  {
    name: "literal props",
    file: "/virtual/literal.tsx",
    source: `import { Row } from "pulsar"

const x = <Row gap={8} fill />
`,
    expected: `import { Row } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "row",
            parent: -1,
            fixed: {
                gap: 8,
                fill: true
            },
            bindings: [],
            childParts: [],
            factory: Row
        }
    ],
    size: 0
});
const x = __render(__T1, []);
`,
  },
  {
    name: "dynamic props",
    file: "/virtual/dynamic.tsx",
    source: `import { Text } from "pulsar"

const x = <Text text={label} strike={done} />
`,
    expected: `import { Text } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "text",
            parent: -1,
            fixed: {},
            bindings: [
                { kind: "prop", node: 0, key: "text", index: 0 },
                { kind: "prop", node: 0, key: "strike", index: 1 }
            ],
            childParts: [],
            factory: Text
        }
    ],
    size: 2
});
const x = __render(__T1, [label, done]);
`,
  },
  {
    name: "events",
    file: "/virtual/events.tsx",
    source: `import { Button } from "pulsar"

const x = Button({ label: "Save", onClick: save })
`,
    expected: `import { Button } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "button",
            parent: -1,
            fixed: { label: "Save" },
            bindings: [{ kind: "event", node: 0, name: "click", index: 0 }],
            childParts: [],
            factory: Button
        }
    ],
    size: 1
});
const x = __render(__T1, [save]);
`,
  },
  {
    name: "spread",
    file: "/virtual/spread.tsx",
    source: `import { Row } from "pulsar"

const x = <Row {...rest} gap={4} />
`,
    expected: `import { Row } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "row",
            parent: -1,
            fixed: { gap: 4 },
            bindings: [{ kind: "spread", node: 0, index: 0 }],
            childParts: [],
            factory: Row
        }
    ],
    size: 1
});
const x = __render(__T1, [rest]);
`,
  },
  {
    name: "conditional children",
    file: "/virtual/conditional.tsx",
    source: `import { Column, Box, Icon } from "pulsar"

const x = <Column>{shown && <Box />}{open ? <Icon name="a" /> : <Icon name="b" />}</Column>
`,
    expected: `import { Column, Box, Icon } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "column",
            parent: -1,
            fixed: {},
            bindings: [
                { kind: "children", node: 0, index: 0 },
                { kind: "children", node: 0, index: 1 }
            ],
            childParts: [],
            factory: Column
        }
    ],
    size: 2
});
const __T2 = __template({
    nodes: [
        {
            type: "box",
            parent: -1,
            fixed: {},
            bindings: [],
            childParts: [],
            factory: Box
        }
    ],
    size: 0
});
const __T3 = __template({
    nodes: [
        {
            type: "icon",
            parent: -1,
            fixed: { name: "a" },
            bindings: [],
            childParts: [],
            factory: Icon
        }
    ],
    size: 0
});
const __T4 = __template({
    nodes: [
        {
            type: "icon",
            parent: -1,
            fixed: { name: "b" },
            bindings: [],
            childParts: [],
            factory: Icon
        }
    ],
    size: 0
});
const x = __render(__T1, [shown && __render(__T2, []), open ? __render(__T3, []) : __render(__T4, [])]);
`,
  },
  {
    name: "list children",
    file: "/virtual/list.tsx",
    source: `import { Row, Text } from "pulsar"

const x = <Row>{items.map((item) => <Text text={item} />)}</Row>
`,
    expected: `import { Row, Text } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "row",
            parent: -1,
            fixed: {},
            bindings: [{ kind: "children", node: 0, index: 0 }],
            childParts: [],
            factory: Row
        }
    ],
    size: 1
});
const __T2 = __template({
    nodes: [
        {
            type: "text",
            parent: -1,
            fixed: {},
            bindings: [{ kind: "prop", node: 0, key: "text", index: 0 }],
            childParts: [],
            factory: Text
        }
    ],
    size: 1
});
const x = __render(__T1, [items.map((item) => __render(__T2, [item]))]);
`,
  },
  {
    name: "nested primitives",
    file: "/virtual/nested.tsx",
    source: `import { Row, Box, Text } from "pulsar"

const x = <Row gap={2}><Box width={4} /><Text text="hi" /></Row>
`,
    expected: `import { Row, Box, Text } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "row",
            parent: -1,
            fixed: { gap: 2 },
            bindings: [],
            childParts: [
                { kind: "node", index: 1 },
                { kind: "node", index: 2 }
            ],
            factory: Row
        },
        {
            type: "box",
            parent: 0,
            fixed: { width: 4 },
            bindings: [],
            childParts: [],
            factory: Box
        },
        {
            type: "text",
            parent: 0,
            fixed: { text: "hi" },
            bindings: [],
            childParts: [],
            factory: Text
        }
    ],
    size: 0
});
const x = __render(__T1, []);
`,
  },
  {
    name: "aliased imports",
    file: "/virtual/alias.tsx",
    source: `import { Row as R, Text as T } from "pulsar"

const x = R({ gap: 2 }, <T text="hi" />)
`,
    expected: `import { Row as R, Text as T } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "row",
            parent: -1,
            fixed: { gap: 2 },
            bindings: [],
            childParts: [{ kind: "node", index: 1 }],
            factory: R
        },
        {
            type: "text",
            parent: 0,
            fixed: { text: "hi" },
            bindings: [],
            childParts: [],
            factory: T
        }
    ],
    size: 0
});
const x = __render(__T1, []);
`,
  },
  {
    name: "opt-out marker",
    file: "/virtual/optout.tsx",
    source: `import { Row } from "pulsar"

// @pulsar no-template
const a = <Row gap={1} />
const b = <Row gap={2} />
`,
    expected: `import { Row } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "row",
            parent: -1,
            fixed: { gap: 2 },
            bindings: [],
            childParts: [],
            factory: Row
        }
    ],
    size: 0
});
// @pulsar no-template
const a = <Row gap={1}/>;
const b = __render(__T1, []);
`,
  },
  {
    name: "jsx text and entities",
    file: "/virtual/entities.tsx",
    source: `import { Row, Text } from "pulsar"

const x = <Row title="a &amp; b"><Text>one &lt; two &#65;</Text></Row>
`,
    expected: `import { Row, Text } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "row",
            parent: -1,
            fixed: { title: "a & b" },
            bindings: [],
            childParts: [{ kind: "node", index: 1 }],
            factory: Row
        },
        {
            type: "text",
            parent: 0,
            fixed: {},
            bindings: [{ kind: "children", node: 1, index: 0 }],
            childParts: [],
            factory: Text
        }
    ],
    size: 1
});
const x = __render(__T1, ["one < two A"]);
`,
  },
  {
    name: "user component child",
    file: "/virtual/user.tsx",
    source: `import { Box } from "pulsar"

const x = <Wrapper><Box /></Wrapper>
`,
    expected: `import { Box } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "box",
            parent: -1,
            fixed: {},
            bindings: [],
            childParts: [],
            factory: Box
        }
    ],
    size: 0
});
const x = <Wrapper>{__render(__T1, [])}</Wrapper>;
`,
  },
  {
    name: "slot order",
    file: "/virtual/order.tsx",
    source: `import { Row, Text } from "pulsar"

const x = Row({ gap: 8, onClick: f }, "hi", cond && <Text text="x" />)
`,
    expected: `import { Row, Text } from "pulsar";
import { __template, __render } from "pulsar/runtime";
const __T1 = __template({
    nodes: [
        {
            type: "row",
            parent: -1,
            fixed: { gap: 8 },
            bindings: [
                { kind: "event", node: 0, name: "click", index: 0 },
                { kind: "children", node: 0, index: 1 },
                { kind: "children", node: 0, index: 2 }
            ],
            childParts: [],
            factory: Row
        }
    ],
    size: 3
});
const __T2 = __template({
    nodes: [
        {
            type: "text",
            parent: -1,
            fixed: { text: "x" },
            bindings: [],
            childParts: [],
            factory: Text
        }
    ],
    size: 0
});
const x = __render(__T1, [f, "hi", cond && __render(__T2, [])]);
`,
  },
]

describe("template transform", () => {
  for (const golden of GOLDENS) {
    test(golden.name, () => {
      const result = transform(golden.source, golden.file)

      expect(result.changed).toBe(true)
      expect(result.code).toBe(golden.expected)
    })
  }

  test("shadowed names", () => {
    const source = `import { Row } from "pulsar"

const f = (Row: typeof Row) => <Row gap={1} />
`

    expect(transform(source, "/virtual/shadow.tsx")).toEqual({ code: source, changed: false })
  })

  test("unresolvable callees", () => {
    const source = `import { Row } from "pulsar"

const factory = () => Row
const a = factory()({ gap: 1 })
const b = styles.Row({ gap: 2 })
`

    expect(transform(source, "/virtual/callee.tsx")).toEqual({ code: source, changed: false })
  })

  test("no templates in file", () => {
    const source = `const x = 1
`

    expect(transform(source, "/virtual/plain.ts")).toEqual({ code: source, changed: false })
  })

  test("file-level opt-out", () => {
    const source = `// @pulsar no-template
import { Row } from "pulsar"

const x = <Row gap={1} />
`

    expect(transform(source, "/virtual/optout-file.tsx")).toEqual({ code: source, changed: false })
  })

  test("rewritten output has no templates left", () => {
    for (const golden of GOLDENS) {
      if (golden.source.includes("@pulsar no-template")) continue

      const first = transform(golden.source, golden.file)

      expect(transform(first.code, golden.file).changed).toBe(false)
    }
  })
})
