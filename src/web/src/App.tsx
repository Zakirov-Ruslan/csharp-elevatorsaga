import { lazy, Suspense, useEffect, useState } from 'react'
import { GamePage } from './pages/GamePage'

// The docs and solutions pages are static read-only pages, so they load on demand
// instead of shipping with the game.
const DocsPage = lazy(() => import('./pages/DocsPage').then((module) => ({ default: module.DocsPage })))
const SolutionsPage = lazy(() =>
  import('./pages/SolutionsPage').then((module) => ({ default: module.SolutionsPage })),
)

type Route = 'game' | 'docs' | 'solutions'

function readRoute(): Route {
  const hash = window.location.hash
  if (hash.startsWith('#/solutions')) {
    return 'solutions'
  }
  return hash.startsWith('#/docs') ? 'docs' : 'game'
}

export default function App() {
  const [route, setRoute] = useState<Route>(readRoute)

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  return (
    <div className={route === 'game' ? 'app-shell app-shell--game' : 'app-shell'}>
      <header className="app-header">
        <a className="app-header__brand" href="#/">
          C# Elevator Saga
        </a>
        <nav className="app-header__nav">
          <a className={route === 'game' ? 'is-active' : ''} href="#/">
            Play
          </a>
          <a className={route === 'docs' ? 'is-active' : ''} href="#/docs">
            Documentation
          </a>
          <a className={route === 'solutions' ? 'is-active' : ''} href="#/solutions">
            Solutions and advice
          </a>
        </nav>
      </header>

      {route === 'game' ? (
        <GamePage />
      ) : (
        <Suspense fallback={<main className="docs-layout" />}>
          {route === 'solutions' ? <SolutionsPage /> : <DocsPage />}
        </Suspense>
      )}
    </div>
  )
}
