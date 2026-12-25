// graf vztahu mezi postavami
import { fireEvent, render, screen } from "@testing-library/react"
import Relations from "../src/Relations.jsx"

test("every character is drawn once and every relationship as a line with its label", () => {
  const hide = vi.fn()
  const { container } = render(<Relations relations={[["Mara", "sister of", "Tobias"], ["Tobias", "fears", "The Captain"], ["Mara", "hunts", "The Captain"]]} hide={hide} />)
  const names = [...container.querySelectorAll("text.name")], label = screen.getByText("sister of")
  expect(names.map(name => name.textContent)).toEqual(["Mara", "Tobias", "The Captain"])
  expect([+names[0].getAttribute("x"), +names[0].getAttribute("y")]).toEqual([300, 40]) // prvni postava je nahore uprostred elipsy
  expect(container.querySelectorAll("line")).toHaveLength(3)
  expect(+label.getAttribute("y")).toBeCloseTo(130) // popisek je ve 40 % cary od Mary (y 40) k Tobiasovi (y 265)
  expect(screen.getByText(/Mara – sister of – Tobias · Tobias – fears – The Captain · Mara – hunts – The Captain/)).toBeTruthy()
  fireEvent.click(screen.getByText("Hide"))
  expect(hide).toHaveBeenCalled()
})
