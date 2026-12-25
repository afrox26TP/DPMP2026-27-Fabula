// pamet pribehu a kontextove okno (llm/story.js) proti falesnemu KoboldCpp
import { continueStory, newStory } from "../../llm/story.js"
import { fakeKobold, isNotes, long, NOTES, part, writer } from "./kobold.js"

test("the memory is updated in steps of 6 000 characters before the plan", async () => {
  const calls = fakeKobold(writer), statuses = []
  const story = newStory({ text: long(14700) })
  await continueStory(story, undefined, undefined, undefined, status => statuses.push(status))
  expect(calls.map(isNotes)).toEqual([true, true, false, false])
  expect([story.memory, story.memoryUpTo]).toEqual([NOTES, 12000])
  expect(statuses).toEqual(["Updating story memory, 0 of 14700 characters", "Updating story memory, 6000 of 14700 characters", "Writing"])
  expect(calls[1].user).toContain(`Notes on the story so far:\n${NOTES}`) // druhy krok navazuje na poznamky z prvniho
  expect(calls[2].user).toContain(`Story memory (notes on the characters and what has happened so far):\n${NOTES}`)
})

test("cut notes are asked for once more and never saved", async () => {
  const calls = fakeKobold(() => ({ text: "Characters:\n- Ma", finish: "length" }))
  const story = newStory({ text: long(6000), memory: "old notes" })
  await expect(continueStory(story)).rejects.toThrow("empty or cut notes")
  expect(calls).toHaveLength(2)
  expect(calls[1].user).toContain("stay under 300 words")
  expect([story.memory, story.memoryUpTo]).toEqual(["old notes", 0])
})

test("only the end of a long story is sent, the memory covers the rest", async () => {
  const calls = fakeKobold(writer), text = long(32500)
  await continueStory(newStory({ text }), undefined, undefined, "An idea.")
  expect(calls.at(-1).user).toContain("Story so far (its beginning is cut off here – the story memory covers it):")
  expect(part(calls.at(-1))).toBe(text.slice(12000)) // nejvys 24 000 znaku, zacatek na nasobku 6 000
})

test("the window moves only together with the memory, in between the prompt keeps its start", async () => {
  const calls = fakeKobold(call => (isNotes(call) ? NOTES : long(2500))), story = newStory({ text: long(30500) }), steps = []
  for (let i = 0; i < 4; i++) {
    const length = story.text.length
    await continueStory(story, undefined, undefined, "An idea.")
    steps.push([length - part(calls.at(-1)).length, story.memoryUpTo]) // kde okno zacina a kam saha pamet
  }
  expect(steps).toEqual([[12000, 30000], [12000, 30000], [12000, 30000], [18000, 36000]])
  const [second, third] = calls.filter(call => !isNotes(call)).slice(1, 3).map(call => call.user)
  expect(third.startsWith(second.slice(0, second.lastIndexOf('\n"""')))).toBe(true) // server z tretiho promptu pocita jen novy text (KV cache)
})

test("a prompt too big for the context loses the start of the story, but never text the memory does not cover", async () => {
  const calls = fakeKobold(writer, 4096), text = long(20000) // misto pro prompt: 4 096 - 1 000 - 100 tokenu
  await continueStory(newStory({ text }), undefined, undefined, "An idea.")
  const sent = part(calls.at(-1))
  expect(text.endsWith(sent) && sent.length < 13000 && sent.length > 2000).toBe(true)
  expect(Math.ceil((calls.at(-1).system + calls.at(-1).user).length / 4.5)).toBeLessThanOrEqual(2996)
  fakeKobold(writer, 1500) // nevejde se ani text, ktery pamet jeste nepokryva
  await expect(continueStory(newStory({ text: long(5999) }), undefined, undefined, "An idea.")).rejects.toThrow("do not fit the model's context")
})
