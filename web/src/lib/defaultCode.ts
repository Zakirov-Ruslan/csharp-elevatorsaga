export const DEFAULT_CONTROLLER_CODE = `using CSharpElevatorSaga.Contracts;

namespace MyElevatorSaga;

// Derive from ElevatorControllerBase to get an overridable hook for every game event.
public sealed class MyController : ElevatorControllerBase
{
    public override void Init(IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
    {
        base.Init(elevators, floors);

        var elevator = elevators[0];

        elevator.Idle += _ =>
        {
            elevator.GoToFloor(0);
            elevator.GoToFloor(1);
        };
    }
}
`
