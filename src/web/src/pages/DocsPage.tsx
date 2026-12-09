import { useEffect } from 'react'

const SECTIONS = [
  { id: 'about', title: 'About the game' },
  { id: 'how-to-play', title: 'How to play' },
  { id: 'basics', title: 'Basics' },
  { id: 'elevator', title: 'Elevator object' },
  { id: 'elevator-events', title: 'Elevator events' },
  { id: 'floor', title: 'Floor object' },
  { id: 'passenger', title: 'Passenger object' },
  { id: 'stage', title: 'Reading the stage' },
]

// Section links share the docs route ("#/docs/<id>"), so App keeps rendering the docs page.
// Plain "#<id>" anchors would look like another route and drop the user back into the game.
const SECTION_HASH_PREFIX = '#/docs/'

function readSectionId(): string | null {
  const hash = window.location.hash
  return hash.startsWith(SECTION_HASH_PREFIX)
    ? decodeURIComponent(hash.slice(SECTION_HASH_PREFIX.length))
    : null
}

export function DocsPage() {
  useEffect(() => {
    document.title = 'C# Elevator Saga — Help and API documentation'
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
        <h2>Documentation</h2>
        <ul>
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`${SECTION_HASH_PREFIX}${section.id}`}>{section.title}</a>
            </li>
          ))}
        </ul>
      </nav>

      <article className="docs-body">
        <h1>C# Elevator Saga — Help and API documentation</h1>

        <section id="about">
          <h2>About the game</h2>
          <p>
            This is a game of programming! Your task is to program the movement of elevators by writing a
            program in <strong>C#</strong>. The code is compiled in your browser with Roslyn and executed
            inside WebAssembly, so nothing is uploaded anywhere.
          </p>
          <p>
            The goal is to transport people efficiently. Depending on how well you do it, you can progress
            through ever more difficult challenges. Only the very best programs complete all the challenges.
          </p>
        </section>

        <section id="how-to-play">
          <h2>How to play</h2>
          <p>
            Enter your code in the editor below the game view and press <strong>Run</strong> to compile and
            start the challenge. Use the <strong>−</strong> and <strong>+</strong> buttons to slow down or
            speed up time, and <strong>Pause</strong> to inspect the current state.
          </p>
          <p>
            If your program contains an error, the diagnostic is shown as a marker in the editor and the
            simulation pauses. <strong>Reset code</strong> restores the default implementation. Your code is
            saved in local storage automatically.
          </p>
          <p>
            The <strong>Generate override</strong> menu inserts an empty override of any overridable
            <code>ElevatorControllerBase</code> member at the end of your class — <kbd>Ctrl</kbd>+
            <kbd>Shift</kbd>+<kbd>O</kbd> opens it too.
          </p>
        </section>

        <section id="basics">
          <h2>Basics</h2>
          <p>
            Your code must declare a class that implements
            <code>IElevatorController</code>. Deriving from <code>ElevatorControllerBase</code> is the
            recommended way, because it already wires every event to an overridable method:
          </p>
          <pre>
            <code>{`using CSharpElevatorSaga.Contracts;

namespace MyElevatorSaga;

public sealed class MyController : ElevatorControllerBase
{
    public override void Init(IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
    {
        base.Init(elevators, floors);

        var elevator = elevators[0];
        elevator.Idle += e => e.GoToFloor(0);
    }

    public override void Update(double dt, IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
    {
        // Called every simulation step. dt is the game seconds since the previous call.
    }
}`}</code>
          </pre>
          <p>
            The following namespaces are imported for you: <code>System</code>,
            <code>System.Collections.Generic</code>, <code>System.Linq</code>,
            <code>System.Threading</code>, <code>System.Threading.Tasks</code> and
            <code>CSharpElevatorSaga.Contracts</code>.
          </p>

          <h3>How to control an elevator</h3>
          <dl>
            <dt>
              <code>elevator.GoToFloor(1);</code>
            </dt>
            <dd>
              Tell the elevator to move to floor 1 after completing other tasks, if any. This has no effect if
              the elevator is already queued to go to that floor.
            </dd>
            <dt>
              <code>if (elevator.CurrentFloor &gt; 2) {'{'} … {'}'}</code>
            </dt>
            <dd>
              <code>CurrentFloor</code> is the rounded floor number the elevator is on. It does not imply the
              elevator is standing still.
            </dd>
          </dl>

          <h3>Listening for events</h3>
          <p>Every event is available both as a C# event and as an overridable virtual method.</p>
          <dl>
            <dt>
              <code>elevator.Idle += e =&gt; e.GoToFloor(0);</code>
            </dt>
            <dd>Raised when the destination queue is empty and the elevator is doing nothing.</dd>
            <dt>
              <code>elevator.FloorButtonPressed += (e, floorNum) =&gt; …</code>
            </dt>
            <dd>Raised when a passenger pressed a button inside the elevator.</dd>
            <dt>
              <code>floor.UpButtonPressed += f =&gt; …</code>
            </dt>
            <dd>Raised when someone pressed the up button on a floor.</dd>
          </dl>
        </section>

        <section id="elevator">
          <h2>Elevator object — <code>IElevator</code></h2>
          <table className="docs-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Type</th>
                <th>Explanation</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>GoToFloor(int floorNumber, bool forceNow = false)</code>
                </td>
                <td>method</td>
                <td>
                  Queue the elevator to go to the specified floor. With <code>forceNow</code> the elevator goes
                  there directly, then continues with the remaining queue.
                </td>
              </tr>
              <tr>
                <td>
                  <code>Stop()</code>
                </td>
                <td>method</td>
                <td>
                  Clear the destination queue and stop the elevator if it is moving. The elevator will
                  probably not stop at a floor, so passengers will not get out.
                </td>
              </tr>
              <tr>
                <td>
                  <code>CheckDestinationQueue()</code>
                </td>
                <td>method</td>
                <td>
                  Re-evaluate the queue after modifying <code>DestinationQueue</code> manually.
                </td>
              </tr>
              <tr>
                <td>
                  <code>GetPressedFloors()</code>
                </td>
                <td>method</td>
                <td>Currently pressed floor numbers inside the elevator.</td>
              </tr>
              <tr>
                <td>
                  <code>CurrentFloor</code>
                </td>
                <td>int</td>
                <td>Rounded floor number the elevator is on.</td>
              </tr>
              <tr>
                <td>
                  <code>DestinationQueue</code>
                </td>
                <td>IList&lt;int&gt;</td>
                <td>
                  The scheduled floors. Mutable; call <code>CheckDestinationQueue()</code> for changes to take
                  effect immediately.
                </td>
              </tr>
              <tr>
                <td>
                  <code>DestinationDirection</code>
                </td>
                <td>ElevatorDirection</td>
                <td>
                  <code>Up</code>, <code>Down</code> or <code>Stopped</code>.
                </td>
              </tr>
              <tr>
                <td>
                  <code>GoingUpIndicator</code> / <code>GoingDownIndicator</code>
                </td>
                <td>bool</td>
                <td>
                  Get or set the direction indicators, which affect boarding behaviour. Turning them both off
                  makes the elevator private.
                </td>
              </tr>
              <tr>
                <td>
                  <code>MaxPassengerCount</code>
                </td>
                <td>int</td>
                <td>Maximum simultaneous passengers.</td>
              </tr>
              <tr>
                <td>
                  <code>LoadFactor</code>
                </td>
                <td>double</td>
                <td>
                  <code>0.0</code> empty, <code>1.0</code> full. Weight based, so not an exact passenger count.
                </td>
              </tr>
              <tr>
                <td>
                  <code>Passengers</code>
                </td>
                <td>IReadOnlyList&lt;IPassenger&gt;</td>
                <td>Passengers currently riding.</td>
              </tr>
              <tr>
                <td>
                  <code>Index</code>
                </td>
                <td>int</td>
                <td>Position of this elevator in the level.</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section id="elevator-events">
          <h2>Elevator events</h2>
          <table className="docs-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Override</th>
                <th>Explanation</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>Idle</code>
                </td>
                <td>
                  <code>OnElevatorIdle(IElevator)</code>
                </td>
                <td>The elevator finished all tasks and is doing nothing.</td>
              </tr>
              <tr>
                <td>
                  <code>FloorButtonPressed</code>
                </td>
                <td>
                  <code>OnElevatorFloorButtonPressed(IElevator, int)</code>
                </td>
                <td>A passenger pressed a floor button inside the elevator.</td>
              </tr>
              <tr>
                <td>
                  <code>PassingFloor</code>
                </td>
                <td>
                  <code>OnElevatorPassingFloor(IElevator, int, ElevatorDirection)</code>
                </td>
                <td>
                  Raised shortly before the elevator passes a floor it is not stopping at — the moment to
                  decide whether to stop after all.
                </td>
              </tr>
              <tr>
                <td>
                  <code>StoppedAtFloor</code>
                </td>
                <td>
                  <code>OnElevatorStoppedAtFloor(IElevator, int)</code>
                </td>
                <td>The elevator arrived at a floor.</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section id="floor">
          <h2>Floor object — <code>IFloor</code></h2>
          <table className="docs-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Type</th>
                <th>Explanation</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>FloorNumber</code>
                </td>
                <td>int</td>
                <td>Zero based floor number.</td>
              </tr>
              <tr>
                <td>
                  <code>IsUpButtonPressed</code> / <code>IsDownButtonPressed</code>
                </td>
                <td>bool</td>
                <td>Whether the corresponding call button is currently lit.</td>
              </tr>
              <tr>
                <td>
                  <code>WaitingPassengers</code>
                </td>
                <td>IReadOnlyList&lt;IPassenger&gt;</td>
                <td>Passengers waiting on this floor.</td>
              </tr>
              <tr>
                <td>
                  <code>UpButtonPressed</code> / <code>DownButtonPressed</code>
                </td>
                <td>event</td>
                <td>
                  Overrides: <code>OnFloorUpButtonPressed</code> / <code>OnFloorDownButtonPressed</code>.
                  Passengers press the button again if they fail to enter an elevator.
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <section id="passenger">
          <h2>Passenger object — <code>IPassenger</code></h2>
          <table className="docs-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Type</th>
                <th>Explanation</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>Weight</code>
                </td>
                <td>double</td>
                <td>Relative weight, 0–100. Contributes to <code>LoadFactor</code>.</td>
              </tr>
              <tr>
                <td>
                  <code>CurrentFloor</code>
                </td>
                <td>int</td>
                <td>Floor the passenger is standing on or riding in.</td>
              </tr>
              <tr>
                <td>
                  <code>DestinationFloor</code>
                </td>
                <td>int</td>
                <td>Floor the passenger wants to reach.</td>
              </tr>
              <tr>
                <td>
                  <code>IsDone</code>
                </td>
                <td>bool</td>
                <td>True once the passenger left the building.</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section id="stage">
          <h2>Reading the stage</h2>
          <p>
            The canvas draws the live simulation state, not just the animation, so it doubles as a
            debugger. Every element maps to a member of the API:
          </p>
          <dl>
            <dt>Direction indicators — the arrows inside the cabin</dt>
            <dd>
              <code>GoingUpIndicator</code> and <code>GoingDownIndicator</code>. An arrow is green while
              its indicator is on and dim while it is off. Passengers waiting on a floor only board an
              elevator whose indicator matches their direction, so keeping both off makes the car private,
              and turning both on while it is idle makes it available to anyone.
            </dd>
            <dt>Destination queue — the numbers inside the cabin</dt>
            <dd>
              The floors currently in <code>DestinationQueue</code>, in queue order. The next target is
              highlighted; <code>·</code> separates floors and <code>+N</code> means N more floors did not
              fit into the row. An empty queue means the cabin shows no numbers.
            </dd>
            <dt>Pressed floor buttons — the dots on the shaft</dt>
            <dd>
              A yellow dot next to an elevator at a floor level means a passenger pressed that floor
              button inside the car (<code>GetPressedFloors()</code>). The dots are independent of the
              destination queue: a press only raises <code>FloorButtonPressed</code>, and queuing the
              floor is up to your controller.
            </dd>
            <dt>Call buttons — the arrows next to the floor numbers</dt>
            <dd>
              The up/down triangles in the left margin show which call buttons are lit on that floor
              (<code>IsUpButtonPressed</code> / <code>IsDownButtonPressed</code>): the up arrow turns green
              for an up call, the down arrow turns red for a down call, and both stay grey while nobody is
              waiting.
            </dd>
          </dl>
          <p>
            The <code>#N</code> label above a shaft is the elevator <code>Index</code>, and the{' '}
            <code>+N</code> label next to a floor means that many waiting passengers did not fit into the
            visible queue band.
          </p>
        </section>
      </article>
    </main>
  )
}
