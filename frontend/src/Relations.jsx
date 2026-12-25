// graf vztahu mezi postavami (bod 7): postavy na elipse, vztah = cara s popiskem, pod grafem tytez vztahy textem
export default function Relations({ relations, hide }) {
  const names = [...new Set(relations.flatMap(([a, , b]) => [a, b]))]
  const at = name => {
    const angle = (2 * Math.PI * names.indexOf(name)) / names.length - Math.PI / 2
    return [300 + 220 * Math.cos(angle), 190 + 150 * Math.sin(angle)]
  }
  return (
    <figure className="relations">
      <svg viewBox="0 0 600 380" role="img" aria-label="Graph of the relationships between the characters">
        {relations.map(([a, label, b], i) => {
          const [x1, y1] = at(a), [x2, y2] = at(b)
          // popisek blize prvni postave: cary pres stred elipsy by jinak mely popisky na stejnem miste
          return <g key={i}><line x1={x1} y1={y1} x2={x2} y2={y2} /><text x={x1 + (x2 - x1) * 0.4} y={y1 + (y2 - y1) * 0.4}>{label}</text></g>
        })}
        {names.map(name => <text key={name} className="name" x={at(name)[0]} y={at(name)[1]}>{name}</text>)}
      </svg>
      <figcaption>{relations.map(([a, label, b]) => `${a} – ${label} – ${b}`).join(" · ")} <button onClick={hide}>Hide</button></figcaption>
    </figure>
  )
}
