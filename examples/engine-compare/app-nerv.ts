import { Database } from "nerv:sqlite"
import { formatSections, runWorkload } from "./workload.ts"

const timeOne = (name: string, fn: () => number): string => {
  const started = performance.now()
  const checksum = fn()

  return `${name.padEnd(8)} ${(performance.now() - started).toFixed(1).padStart(8)} ms  ${checksum}`
}

console.log("engine: nerv")
console.log(formatSections(runWorkload()))
console.log(
  timeOne("sqlite", () => {
    const db = new Database(":memory:")

    db.run("create table t (id integer, text text)")

    const insert = db.prepare("insert into t values (?, ?)")

    db.transaction(() => {
      for (let i = 0; i < 20000; i++) insert.run(i, `t${i}`)
    })()

    const rows = db.query("select id, text from t where id % 2 = 0").all() as Array<{ id: number; text: string }>

    db.close()

    return rows.reduce((sum, row) => sum + row.id, 0)
  }),
)

console.log(
  timeOne("sqlite-bulk", () => {
    const db = new Database(":memory:")
    db.run("create table t (id integer, text text)")

    const values = Array.from({ length: 20000 }, (_, i) => `(${i},'t${i}')`).join(",")

    db.run(`insert into t values ${values}`)

    const rows = db.query("select id from t where id % 2 = 0").all() as Array<{ id: number }>

    db.close()

    return rows.reduce((sum, row) => sum + row.id, 0)
  }),
)

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"

const dir = mkdtempSync(join(tmpdir(), "fs-bench-"))

console.log(
  timeOne("fs-many", () => {
    let total = 0

    for (let i = 0; i < 1000; i++) {
      const path = join(dir, `f${i}.txt`)

      writeFileSync(path, `row ${i}`)
      total += readFileSync(path, "utf8").length
    }

    return total
  }),
)

console.log(
  timeOne("fs-batch", () => {
    const text = Array.from({ length: 1000 }, (_, i) => `row ${i}`).join("\n")
    const path = join(dir, "big.txt")

    writeFileSync(path, text)

    return readFileSync(path, "utf8").length
  }),
)

rmSync(dir, { recursive: true, force: true })
