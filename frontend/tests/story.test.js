// logika psani (llm/story.js) proti falesnemu KoboldCpp: jeden krok pokracovani
import { continueStory, newStory } from "../../llm/story.js"
import { fakeKobold, writer } from "./kobold.js"

test("an empty story starts with an opening scene, without a plan", async () => {
  const calls = fakeKobold(() => "It was raining.")
  const story = newStory({ genre: "Mystery", premise: "A radio operator hears a dead ship." })
  expect(await continueStory(story)).toBe("It was raining.")
  expect(calls).toHaveLength(1)
  expect(calls[0].user).toMatch(/^Genre: Mystery\n\nPremise: A radio operator hears a dead ship\.\n\nWrite the opening scene/)
})

test("a step plans the next beats and then writes them", async () => {
  const calls = fakeKobold(writer), plans = [], pieces = []
  const story = newStory({ text: "Mara listened." })
  await continueStory(story, plan => plans.push(plan), piece => pieces.push(piece))
  expect(plans).toEqual(["1. Mara answers the call.\n2. Tobias cuts the power."])
  expect(calls[1].user).toContain("add no events of your own): 1. Mara answers the call.\n2. Tobias cuts the power.")
  expect([story.text, pieces.join("")]).toEqual(["Mara listened.\n\nShe answered.", "She answered."])
  expect(calls.map(c => [c.max_tokens, c.dry_multiplier])).toEqual([[200, undefined], [1000, 0.8]]) // DRY jen pro prozu
})

test("a chosen idea is written instead of a plan from the model", async () => {
  const calls = fakeKobold(writer)
  await continueStory(newStory({ text: "Mara listened." }), undefined, undefined, "Mara runs to the pier.")
  expect(calls).toHaveLength(1)
  expect(calls[0].user).toContain("add no events of your own): Mara runs to the pier.")
})

test("a reply cut by the token limit loses its unfinished end", async () => {
  const cut = call => ({ finish: "length", text: call.max_tokens == 200 ? "1. Mara answers.\n2. Tobias cuts the" : "She answered. Then the lights" })
  const calls = fakeKobold(cut)
  expect(await continueStory(newStory({ text: "Mara listened." }))).toBe("She answered.")
  expect(calls[1].user).toContain("1. Mara answers.")
  expect(calls[1].user).not.toContain("Tobias cuts the")
})

test("an empty plan or text is an error and the story is not changed", async () => {
  const story = newStory({ text: "Mara listened." })
  fakeKobold(() => "")
  await expect(continueStory(story)).rejects.toThrow("empty or cut plan")
  await expect(continueStory(story, undefined, undefined, "An idea.")).rejects.toThrow("no text")
  expect(story.text).toBe("Mara listened.")
})
