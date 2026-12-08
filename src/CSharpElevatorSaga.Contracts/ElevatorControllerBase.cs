namespace CSharpElevatorSaga.Contracts;

/// <summary>
/// Convenience base class for player code. It subscribes to every engine event once and
/// forwards them to overridable methods, so a controller only has to override what it needs.
/// </summary>
public abstract class ElevatorControllerBase : IElevatorController
{
    private IReadOnlyList<IElevator> _elevators = Array.Empty<IElevator>();
    private IReadOnlyList<IFloor> _floors = Array.Empty<IFloor>();

    /// <summary>Elevators of the current level.</summary>
    protected IReadOnlyList<IElevator> Elevators => _elevators;

    /// <summary>Floors of the current level.</summary>
    protected IReadOnlyList<IFloor> Floors => _floors;

    /// <inheritdoc />
    public virtual void Init(IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
    {
        _elevators = elevators;
        _floors = floors;

        foreach (var elevator in elevators)
        {
            elevator.Idle += OnElevatorIdle;
            elevator.FloorButtonPressed += OnElevatorFloorButtonPressed;
            elevator.PassingFloor += OnElevatorPassingFloor;
            elevator.StoppedAtFloor += OnElevatorStoppedAtFloor;
        }

        foreach (var floor in floors)
        {
            floor.UpButtonPressed += OnFloorUpButtonPressed;
            floor.DownButtonPressed += OnFloorDownButtonPressed;
        }
    }

    /// <inheritdoc />
    public virtual void Update(double dt, IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
    {
        _elevators = elevators;
        _floors = floors;
    }

    /// <summary>Called when an elevator ran out of destinations and is idle.</summary>
    protected virtual void OnElevatorIdle(IElevator elevator)
    {
    }

    /// <summary>Called when a passenger pressed a floor button inside an elevator.</summary>
    protected virtual void OnElevatorFloorButtonPressed(IElevator elevator, int floorNumber)
    {
    }

    /// <summary>Called shortly before an elevator passes a floor it is not stopping at.</summary>
    protected virtual void OnElevatorPassingFloor(IElevator elevator, int floorNumber, ElevatorDirection direction)
    {
    }

    /// <summary>Called when an elevator stopped at a floor.</summary>
    protected virtual void OnElevatorStoppedAtFloor(IElevator elevator, int floorNumber)
    {
    }

    /// <summary>Called when someone pressed the up button on a floor.</summary>
    protected virtual void OnFloorUpButtonPressed(IFloor floor)
    {
    }

    /// <summary>Called when someone pressed the down button on a floor.</summary>
    protected virtual void OnFloorDownButtonPressed(IFloor floor)
    {
    }
}
