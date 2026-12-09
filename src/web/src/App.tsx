import { lazy, Suspense, useEffect, useState } from 'react'
import { GamePage } from './pages/GamePage'

// The docs are a static read-only page, so they load on demand instead of shipping with the game.
const DocsPage = lazy(() => import('./pages/DocsPage').then((module) => ({ default: module.DocsPage })))

type Route = 'game' | 'docs'

function readRoute(): Route {
  return window.location.hash.startsWith('#/docs') ? 'docs' : 'game'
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
        </nav>
      </header>

      {route === 'game' ? (
        <GamePage />
      ) : (
        <Suspense fallback={<main className="docs-layout" />}>
          <DocsPage />
        </Suspense>
      )}
    </div>
  )
}
