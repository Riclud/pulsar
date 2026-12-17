import { App, Button, Column, Row, Text, createState } from "pulsar"

const state = createState({ tick: 0, rows: 2000, running: true })

const app = new App()

const ticker = setInterval(() => {
  if (state.running) state.tick++
}, 16)

app.on("quit", () => clearInterval(ticker))

app.window("main").render(() => {
  const rows = Array.from({ length: state.rows }, (_, index) => {
    return Row(
      { key: `row-${index}`, gap: 8, padding: 2 },
      Text({ key: `i-${index}`, text: `Row ${index}` }),
      Text({ key: `s-${index}`, text: `score ${(index + state.tick) % 100}` }),
      Text({ key: `u-${index}`, text: state.tick % 5 === index % 5 ? "updated" : "same" }),
    )
  })

  return Column(
    { padding: 12, gap: 8, fill: true },
    Row(
      { gap: 8 },
      Text({ text: `tick ${state.tick}`, size: 18 }),
      Button({ label: state.running ? "pause" : "resume", onClick: () => (state.running = !state.running) }),
    ),
    Column({ gap: 2 }, ...rows),
  )
})
