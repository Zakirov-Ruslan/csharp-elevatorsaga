# C# Elevator Saga

A C# port of [Elevator Saga](https://github.com/magwo/elevatorsaga) by Magnus Wolffelt, where the
game is programmed in **C#** instead of JavaScript. Player code is compiled in the browser with
**Roslyn** and executed inside the **.NET WebAssembly** runtime; the UI is
**React + TypeScript + Monaco**.

Everything runs client side — no server, no uploads, no CDN calls.

![C# Elevator Saga running level 1: the canvas stage with waiting passengers and an elevator next to
the C# controller editor](docs/screenshot.png)

The original game and this port are both released under the MIT license (see
[Credits](#credits) and [LICENSE](LICENSE)).

## Layout

| Path | Purpose |
| --- | --- |
| `src/CSharpElevatorSaga.sln` | Solution for all C# projects, including the test project under `tests/`. |
| `src/Directory.Build.props` | Shared MSBuild settings (`LangVersion`, `Nullable`, analyzers) inherited by every project under `src/`; `tests/` imports the same file. |
| `src/CSharpElevatorSaga.Contracts` | The contract between engine and player code: `IElevatorController`, `IElevator`, `IFloor`, `IPassenger`, `ElevatorControllerBase`. Also fed to Roslyn as a `MetadataReference`. |
| `src/CSharpElevatorSaga.Engine` | Pure simulation: elevator physics, floors, passengers, destination queue facade, levels, batched state writer. No browser, no Roslyn. |
| `src/CSharpElevatorSaga.Compiler` | Roslyn wrapper: `UserCodeCompiler.Compile(code)` → PE image + Monaco-shaped diagnostics, with a small result cache. |
| `src/CSharpElevatorSaga.Wasm` | `[JSExport]` entry point hosted in a Web Worker. Also generates the override-snippet list from the real `ElevatorControllerBase`. |
| `tests/CSharpElevatorSaga.Engine.Tests` | xUnit tests for physics, queueing, passenger flow and challenge evaluation. |
| `src/web` | Vite + React + TS + Monaco front end, canvas renderer, docs page. |

## Requirements

- .NET SDK 10 (the projects target `net10.0`; the WASM host uses `Microsoft.NET.Sdk.WebAssembly`)
- Node.js 20+
- No `wasm-tools` workload is required. The bundle is published untrimmed on purpose (see below).

## Run

```bash
# 1. publish the .NET bundle into src/web/wasm/_framework
cd src/web
npm install
npm run build:wasm      # dotnet publish + copy

# 2. dev server (reuses the existing bundle)
npm run dev             # http://localhost:5173

# rebuild the bundle and start the dev server in one go
npm run dev:wasm

# production build (publishes, type-checks and copies _framework into dist/)
npm run build
npm run preview
```

Tests:

```bash
dotnet test src/CSharpElevatorSaga.sln
```

## Deploy (GitHub Pages)

`.github/workflows/deploy.yml` publishes the site on every push to `main` (and on demand via
*Run workflow*): it installs the .NET 10 SDK and Node 22, runs `npm ci` and `npm run build` (which
publishes the untrimmed WASM bundle, type-checks and bundles with Vite), then uploads `src/web/dist`
with the official Pages actions.

Repository setup, once:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions**
2. Push to `main`, or trigger *Deploy to GitHub Pages* manually.

The site is served from `https://<owner>.github.io/<repo>/`, so the workflow passes
`BASE_PATH=/<repo>/` to Vite. That value becomes `base` and also prefixes
`_framework/dotnet.js` in the worker, which is why the runtime URL must stay
`${import.meta.env.BASE_URL}_framework/dotnet.js` rather than a root-relative path. To reproduce the
deployed build locally:

```powershell
$env:BASE_PATH = '/csharp-elevatorsaga/'
npm run build
npm run preview
```

Notes:

- `src/web/public/.nojekyll` ships into `dist/`, so the `_framework` folder survives Jekyll if the site
  is ever deployed from a branch instead of Actions.
- No `404.html` fallback is needed: routing is hash-based (`#/`, `#/docs`).
- Pages cannot set custom headers, and none are required — the WASM host is single-threaded, so no
  COOP/COEP or `SharedArrayBuffer`. The COOP/COEP headers in `wasmBundlePlugin` only serve the dev
  server.
- The first visit downloads the ~13 MB brotli payload; later visits are served from the HTTP cache.

## Architecture notes

### Batched state push

Each animation frame crosses the JS ↔ .NET boundary exactly once:

```ts
const state: SimulationState = await engine.frame(dt)   // → SagaExports.GetSimulationStateJson(dt)
```

`SimulationStateWriter` serializes the whole world (floors, waiting passengers, elevators,
passengers inside elevators, pressed buttons, queue, statistics, challenge status) into a single
compact JSON document. The renderer then does one linear pass per entity group over that object.
Measured cost on a 3-floor level: **~0.44 ms per frame** including the simulation step, and the
payload is ~1.3 KB.

### Passenger animation is presentation-only

The engine never sends passenger coordinates. `src/web/src/lib/passengerPresenter.ts` diffs consecutive
frames by `passenger.id` and derives the motion: stable queue slots on a floor, a one-second linear
walk into an elevator slot (in elevator-local space, so it follows a moving car) and a short walk to
the right after leaving. Animation clocks use `state.elapsed` deltas instead of wall-clock time, so
pausing and the time scale behave exactly like the simulation; above 8× speed passengers snap
between positions instead of animating.

### Level preview without compiling

`SagaExports.PreviewLevel(level)` builds the world for the selected challenge and serializes it with
the same writer, but never attaches a controller and never advances time. The payload is a regular
`SimulationState`, so the stage renders the empty building — floors, shafts, elevators, call buttons
— the moment the runtime boots, and the renderer needs no preview-specific code. The stage keeps
that frame until the first real frame of a run replaces it; changing the challenge stops the current
run, resets the statistics and shows the new level's preview.

### Fit-to-view stage

`worldViewport` scales the world down until the whole building fits the stage, so tall levels
(21 floors) never produce scrollbars. The zoom factor is not clamped at 1 anymore, only at a `0.2`
safety floor. Because the geometry now shrinks, floor numbers, call arrows and elevator ids are
drawn in a second, screen-space pass (`drawLabels`) so they stay legible: their size grows with the
zoom up to 1.5× and never drops below the base 10–12 px. Floor separators use a `1 / scale` line
width to stay one pixel wide.

### Why a Web Worker

The .NET runtime is created at **module scope** of `src/web/src/worker/saga.worker.ts`, because
`dotnet.create()` never completes when awaited from inside a message handler (the worker event loop
is blocked there). Hosting it in a worker keeps Roslyn compilation (~1.7 s cold, ~0.1 s warm) and
the simulation off the UI thread.

### `[JSExport]` instead of `[JSInvokable]`

The original plan was a Blazor WASM app with `[JSInvokable]`. Blazor's JS interop needs Blazor's own
host and a renderer attached to the DOM, which cannot run inside a Web Worker. The WebAssembly SDK
(`Microsoft.NET.Sdk.WebAssembly`) plus `[JSExport]` gives plain static calls from the worker with no
DOM dependency, so it was chosen instead. The exports live in
[`SagaExports`](src/CSharpElevatorSaga.Wasm/SagaExports.cs).

Note that `[JSExport]` members are reachable only through their C# namespace:
`exports.CSharpElevatorSaga.Wasm.SagaExports.*`.

### Trimming must stay off

Player assemblies are produced at runtime and loaded with `Assembly.Load`, so the trimmer cannot see
what they reference. `Microsoft.NET.Sdk.WebAssembly` enables `PublishTrimmed` by default; with it on,
members that only the generated code uses are removed from the framework and surface as
`MissingMethodException` inside the simulation — for example the .NET 10
`Enumerable.Max<TSource>(IEnumerable<TSource>, Func<TSource, int>)` overload, or reflection APIs such
as `Type.GetMethods()`. The project therefore sets `PublishTrimmed=false` and ships the full BCL; do
not re-enable trimming while code is compiled at run time. The trade-off is bundle size: ~46 MB of IL
(~13 MB brotli) instead of ~19 MB, served once and then cached.

`WasmEnableWebcil` is also off. An untrimmed bundle wrapped in webcil makes Mono fail to resolve type
forwarders (`System.Runtime` → `System.Runtime.InteropServices.RuntimeInformation`, for instance),
which aborts start-up with `TypeLoadException`; plain `.dll` files load correctly.

### Roslyn notes

- References come from `Basic.Reference.Assemblies.Net100` (in-memory reference assemblies) plus the
  **embedded copy of `CSharpElevatorSaga.Contracts.dll`**. The compiler project embeds it at build
  time, so the compile-time contract is byte-identical to the one loaded at run time.
- Compilation uses `concurrentBuild: false`. With a concurrent build, Roslyn's CLS-compliance checker
  calls `Task.Wait`, which throws `PlatformNotSupportedException: Cannot wait on monitors on this
  runtime` in single-threaded WASM.
- A small prelude adds implicit `using` directives (`System`, `System.Linq`, `CSharpElevatorSaga.Contracts`, …).
- Compile results are cached by source hash (`UserCodeCompiler`, capacity 8).

## Player API

`ElevatorControllerBase` mirrors the original `elevator` / `floor` objects and exposes every event as
an overridable method, which is what powers the editor's **Generate override** menu:

| Event | Override |
| --- | --- |
| `Idle` | `OnElevatorIdle(IElevator)` |
| `FloorButtonPressed` | `OnElevatorFloorButtonPressed(IElevator, int)` |
| `PassingFloor` | `OnElevatorPassingFloor(IElevator, int, ElevatorDirection)` |
| `StoppedAtFloor` | `OnElevatorStoppedAtFloor(IElevator, int)` |
| `UpButtonPressed` | `OnFloorUpButtonPressed(IFloor)` |
| `DownButtonPressed` | `OnFloorDownButtonPressed(IFloor)` |

The full reference is rendered in the app under **Documentation** (`#/docs`), ported from the
original `documentation.html` and updated to the C# API.

## Editor extras

- **Generate override ▾** (or `Ctrl+Shift+O`) inserts a stub for any overridable member at the end of
  the class. The list is built by reflecting over the real `ElevatorControllerBase`, so it cannot
  drift from the API; members already overridden in the editor are disabled.
- Autocomplete uses metadata reflected from the Contracts assembly at boot: members after `.` are
  filtered by a lightweight type hint (`IElevator elevator`, `var e = elevators[0]`, `foreach` over
  `elevators`/`floors`/`Passengers`), methods insert as snippets, and lists offer common LINQ calls.
- The Contracts XML documentation is embedded and parsed once, so completion details and hover
  tooltips show the real summaries (and parameter descriptions) for API members, types and inferred
  local variables.
- **Compile** checks the code without starting the level, and **Run** compiles and starts it. Both
  open the problems panel under the editor, where each diagnostic can be clicked to jump to its
  location; the **Problems** button (or the panel's ×) toggles that panel.
- Diagnostics also appear as Monaco markers; the simulation pauses on the first player-code exception.
- Code and the selected challenge persist in `localStorage`.

## Levels

`LevelCatalog` ports all 19 levels from `challenges.js`, including capacities, spawn rates and the
four original win conditions. Custom levels with tweakable elevator speed/acceleration/spawn rate are
a natural next step: `LevelOptions` already contains the knobs, and `Level` pairs them with a
`ChallengeCondition`.

## Credits

This project is a reimplementation and would not exist without the original:

- **[Elevator Saga](https://github.com/magwo/elevatorsaga)** by **Magnus Wolffelt** — the game
  concept, rules, level definitions (`challenges.js`), API shape and visual style.
  Play the original at <https://play.elevatorsaga.com>.
- The passenger silhouettes, elevator geometry and floor layout follow the original game's CSS and
  canvas code; the engine is a port of its `world.js` / `elevator.js` / `passenger.js` behaviour.

The original is MIT licensed; its copyright notice and license text are reproduced in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Third-party libraries (Roslyn,
`Basic.Reference.Assemblies`, React, Monaco Editor, Vite) are used under their own licenses.

## License

[MIT](LICENSE) © 2026 Ruslan Zakirov.

