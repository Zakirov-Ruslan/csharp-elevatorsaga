import { useEffect } from 'react'
import { COMPLETE_SOLUTION_CODE } from '../lib/solutionCode'

const SECTIONS = [
  { id: 'solution', title: 'Complete solution' },
  { id: 'advice', title: 'What makes it work' },
]

// Section links share the solutions route ("#/solutions/<id>"), so App keeps rendering this page.
// Plain "#<id>" anchors would look like another route and drop the user back into the game.
const SECTION_HASH_PREFIX = '#/solutions/'

function readSectionId(): string | null {
  const hash = window.location.hash
  return hash.startsWith(SECTION_HASH_PREFIX)
    ? decodeURIComponent(hash.slice(SECTION_HASH_PREFIX.length))
    : null
}

export function SolutionsPage() {
  useEffect(() => {
    document.title = 'C# Elevator Saga — Solutions and advice'
  }, [])

  // The hash is not a bare element id, so the browser does not scroll by itself.
  useEffect(() => {
    const scrollToSection = () => {
      const id = readSectionId()
      if (id) {
        document.getElementById(id)?.scrollIntoView({ block: 'start' })
      }
    }

    scrollToSection()
    window.addEventListener('hashchange', scrollToSection)
    return () => window.removeEventListener('hashchange', scrollToSection)
  }, [])

  return (
    <main className="docs-layout">
      <nav className="docs-nav">
        <h2>Solutions</h2>
        <ul>
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`${SECTION_HASH_PREFIX}${section.id}`}>{section.title}</a>
            </li>
          ))}
        </ul>
      </nav>

      <article className="docs-body">
        <h1>Solutions and advice</h1>
        <p>
          Stuck on a level? The controller below completes every challenge in the game. The notes after
          the code explain the ideas that make it work, so you can adapt them to your own solution
          instead of copying it wholesale.
        </p>

        <section id="solution">
          <h2>Complete solution</h2>
          <p>
            Paste the whole class into the editor and press <strong>Run</strong>. Everything is compiled
            in your browser, so the code never leaves your machine.
          </p>
          <pre className="docs-code">
            <code>{COMPLETE_SOLUTION_CODE}</code>
          </pre>
        </section>

        <section id="advice">
          <h2>What makes it work</h2>
          <p>Three ideas separate this controller from a naive implementation:</p>
          <ol className="docs-advice">
            <li>
              <strong>Rewrite the destination queue instead of appending to it.</strong> The contract API
              only lets you push floors to the front or the back of <code>DestinationQueue</code>, which
              makes movement hard to control. The solution clears the queue, writes the single floor the
              elevator should visit next, and calls <code>CheckDestinationQueue()</code>. That gives the
              controller full authority over where every elevator is heading.
            </li>
            <li>
              <strong>Always keep the direction indicators correct.</strong> Passengers on a floor only
              board an elevator that announces a matching direction. If <code>GoingUpIndicator</code> and
              <code>GoingDownIndicator</code> are stale, waiting people will ignore the car no matter how
              good its route is. Set both indicators to match the direction the elevator will travel next,
              and turn both on while it is idle.
            </li>
            <li>
              <strong>Pick up and drop off along the direction of travel.</strong> Let the elevator sweep
              cyclically from the lowest target to the highest: serve every car button and matching call
              on the way up, then reverse and serve everything on the way down. Passengers are collected
              and dropped off while the elevator passes their floors, instead of dedicating a separate
              trip to each request.
            </li>
          </ol>
        </section>
      </article>
    </main>
  )
}
