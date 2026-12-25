// nastroje nad pribehem (llm/story.js) proti falesnemu KoboldCpp: navrhy, kartoteka, shrnuti, styl, prepis a volitelne nastroje z bodu 7
import { checkConsistency, deriveStyle, describeEntry, mapRelations, newStory, rewritePassage, suggestIdeas, suggestOutline, suggestTitles, summarizeChapter, talkTo } from "../../llm/story.js"
import { fakeKobold, long, NOTES, part } from "./kobold.js"

const TEXT = "Tobias slept.\n\nMara listened.\n\nThe ship sank." // prostredni odstavec je na pozicich 15–29
const story = fields => newStory({ text: TEXT, ...fields })

test("ideas are read from a numbered list and a cut last line is dropped", async () => {
  fakeKobold(() => ({ text: "Here are three ideas:\n1. **Mara** answers.\n2) Tobias lies.\n3. The lights go", finish: "length" }))
  expect(await suggestIdeas(story())).toEqual(["Mara answers.", "Tobias lies."])
  await expect(suggestIdeas(newStory())).rejects.toThrow("Start it with Continue")
})

test("the outline comes from the genre and premise alone", async () => {
  const calls = fakeKobold(() => "1. Arrival.\n2. The call.")
  expect(await suggestOutline(story({ genre: "Mystery", premise: "A dead ship calls." }))).toBe("1. Arrival.\n2. The call.")
  expect(calls[0].user).toMatch(/^Genre: Mystery\n\nPremise: A dead ship calls\.\n\nCreate an outline/)
  await expect(suggestOutline(story())).rejects.toThrow("First write the premise")
})

test("titles and the blurb are split and lose quotes and Markdown", async () => {
  fakeKobold(() => 'Titles:\n1. "The Dead Channel"\n2. **Static**\n\nBlurb:\nMara hears a ship that sank.')
  expect(await suggestTitles(story())).toEqual({ titles: ["The Dead Channel", "Static"], blurb: "Mara hears a ship that sank." })
  fakeKobold(() => "1. Static")
  await expect(suggestTitles(story())).rejects.toThrow("no titles or no blurb")
})

test("a codex description is asked for by kind and name, with the chosen codex entries in the prompt", async () => {
  const calls = fakeKobold(() => " A lighthouse keeper. ")
  const codex = [{ name: "Mara", kind: "character", description: "Radio operator." }, { name: "Pier", kind: "place", description: "" }]
  expect(await describeEntry(story({ codex }), "character", "Tobias")).toBe("A lighthouse keeper.")
  expect(calls[0].user).toContain("Codex (characters, places and items to keep consistent):\n- Mara (character): Radio operator.\n- Pier (place)\n")
  expect(calls[0].user).toContain('Write a codex entry for the character "Tobias"')
})

test("a chapter is summarized whole or not at all", async () => {
  const calls = fakeKobold(() => "Mara heard the call.", 4096)
  expect(await summarizeChapter("  Mara listened.\n")).toBe("Mara heard the call.")
  expect(calls[0].user).toMatch(/^Chapter:\n"""\nMara listened\.\n"""\n\nSummarize this chapter/)
  await expect(summarizeChapter(long(17000))).rejects.toThrow("too long to summarize") // 3 778 tokenu se do 4 096 - 300 - 100 nevejde
  await expect(summarizeChapter(" ")).rejects.toThrow("The chapter is empty")
  expect(calls).toHaveLength(1)
})

test("the style is derived from three excerpts of a long story", async () => {
  const calls = fakeKobold(() => "- **Tense:** past.")
  const style = await deriveStyle(long(40000))
  expect(style.description).toBe("- Tense: past.")
  expect(part(calls[0]).split("\n[…]\n").map(excerpt => excerpt.length <= 4000)).toEqual([true, true, true])
  expect(style.samples.length).toBeLessThanOrEqual(3010) // ukazka do promptu je kratsi, 3 x 1 000 znaku
  fakeKobold(() => ({ text: "- Tense", finish: "length" }))
  await expect(deriveStyle("Mara listened.")).rejects.toThrow("empty or cut style guide")
})

test("a rewrite sees only the story before the passage and keeps the whitespace around it", async () => {
  const calls = fakeKobold(() => "She listened hard.\n")
  expect(await rewritePassage(story({ memory: NOTES, memoryUpTo: 20 }), 13, 31, "Make it tense.")).toBe("\n\nShe listened hard.\n\n")
  expect(calls[0].user).toContain('Story so far:\n"""\nTobias slept.\n"""\n\nPassage to rewrite (2 words):\n"""\nMara listened.\n"""\n\nRewrite the passage. Instruction: Make it tense.')
  expect(calls[0].user).not.toContain("Story memory") // pamet uz pokryva i prepisovany kus, prozradila by dej po nem
  expect(calls[0].user).not.toContain("The ship sank")
  await expect(rewritePassage(story(), 13, 15, "")).rejects.toThrow("Select the passage")
})

test.each([["Shorten", "Shorten it to about half", 2600, 0.8], ["Expand", "Expand it to about twice", 5200, 0.8], ["Proofread", "Proofread it: correct only", 2600, 0.4]])("%s has its own instruction, length limit and temperature", async (kind, instruction, max_tokens, temperature) => {
  const calls = fakeKobold(() => "Done.")
  await rewritePassage(newStory({ text: long(9000) }), 0, 9000, "ignored", undefined, kind) // 9 000 znaku = 2 000 tokenu
  expect(calls[0]).toMatchObject({ max_tokens, temperature })
  expect(calls[0].user).toContain(`Rewrite the passage. Instruction: ${instruction}`)
  expect(calls[0].user).not.toContain("ignored")
})

test("relationships are read from plain lines or a Markdown table", async () => {
  fakeKobold(() => "| Name | relationship | Name |\n|---|---|---|\n| **Mara** | sister of | Tobias |\n- Tobias | fears | The Captain\nMara | talks to | Mara\nnonsense")
  expect(await mapRelations(story())).toEqual([["Mara", "sister of", "Tobias"], ["Tobias", "fears", "The Captain"]])
  fakeKobold(() => "There are none.")
  await expect(mapRelations(story())).rejects.toThrow("no relationships")
})

test("the consistency check gets the passage and the story before it, and returns the problems", async () => {
  const calls = fakeKobold(() => '1. "blue eyes" – the codex says green.\n2. "the pier" – she is in the tower.')
  expect(await checkConsistency(story(), 15, 29)).toEqual(['"blue eyes" – the codex says green.', '"the pier" – she is in the tower.'])
  expect(calls[0].system).toMatch(/^You are a careful editor/)
  expect(calls[0].user).toMatch(/^Story so far:\n"""\nTobias slept\.\n"""\n\nText to check:\n"""\nMara listened\.\n"""/)
  fakeKobold(() => "No inconsistencies found.")
  expect(await checkConsistency(story(), 15, 29)).toEqual([])
  fakeKobold(() => '"blue eyes", the codex says green.\n\n- "the pier" - she is in the tower.\n"blue eyes", the codex says green.') // bez cisel a s opakovanim
  expect(await checkConsistency(story(), 15, 29)).toEqual(['"blue eyes", the codex says green.', '"the pier" - she is in the tower.'])
  fakeKobold(() => "It all looks fine to me")
  await expect(checkConsistency(story(), 15, 29)).rejects.toThrow("no list of inconsistencies")
  await expect(checkConsistency(story(), 13, 15)).rejects.toThrow("no text to check")
})

test("a character answers in its own voice and gets the last 12 lines of the conversation", async () => {
  const calls = fakeKobold(() => "Mara: I heard them. All of them.")
  const history = Array.from({ length: 13 }, (_, i) => ({ from: i % 2 ? "character" : "user", text: `line ${i}` }))
  expect(await talkTo(story(), { name: "Mara", description: "Radio operator." }, history)).toBe("I heard them. All of them.")
  expect(calls[0].system).toMatch(/^You are Mara, a character in the story the user is writing\. The codex says about you: Radio operator\./)
  expect(calls[0].user).toContain("Your conversation with the writer so far:\nMara: line 1\n\nWriter: line 2")
  expect(calls[0].user).not.toContain("line 0")
  expect(calls[0].user).toMatch(/Writer: line 12\n\nReply to the writer's last line as Mara\.$/)
})
