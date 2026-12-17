export interface Section {
  name: string
  ms: number
  checksum: number
}

const time = (name: string, fn: () => number): Section => {
  const started = performance.now()
  const checksum = fn()

  return { name, ms: performance.now() - started, checksum }
}

const fib = (n: number): number => (n < 2 ? n : fib(n - 1) + fib(n - 2))

export const runWorkload = (): Section[] => {
  return [
    time("arith", () => {
      let x = 1

      for (let i = 0; i < 3000000; i++) x = (x * 6 * 7 + (i & 255) * 2 * 3) % 1000003

      return x
    }),
    time("fields", () => {
      let sum = 0

      for (let i = 0; i < 500000; i++) {
        const o = { a: i, b: i * 2, c: i & 7 }

        sum += o.a + o.b + o.c
      }

      return sum
    }),
    time("strings", () => {
      const parts: string[] = []

      for (let i = 0; i < 100000; i++) parts.push(`row ${i} ${i % 97}`)

      return parts.join(",").length
    }),
    time("json", () => {
      const data = Array.from({ length: 20000 }, (_, i) => ({ i, text: `t${i}`, ok: i % 2 === 0 }))
      const text = JSON.stringify(data)

      return (JSON.parse(text) as unknown[]).length
    }),
    time("fib", () => fib(22)),
  ]
}

export const formatSections = (sections: Section[]): string => {
  return sections.map((s) => `${s.name.padEnd(8)} ${s.ms.toFixed(1).padStart(8)} ms  ${s.checksum}`).join("\n")
}
