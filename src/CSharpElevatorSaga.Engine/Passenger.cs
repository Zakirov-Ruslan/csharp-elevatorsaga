namespace CSharpElevatorSaga.Engine;

/// <summary>
/// A person in the simulation. Port of <c>user.js</c>, including the short enter/exit
/// animations that gate when a passenger presses a button or leaves the building.
/// </summary>
public sealed class Passenger : IPassenger
{
    private readonly ErrorSink _errors;

    internal Passenger(int id, double weight, string displayType, ErrorSink errors)
    {
        Id = id;
        Weight = weight;
        DisplayType = displayType;
        _errors = errors;
    }

    public int Id { get; }

    public double Weight { get; }

    public int CurrentFloor { get; internal set; }

    public int DestinationFloor { get; internal set; }

    public bool IsDone { get; internal set; }

    /// <summary>Visual variant: <c>child</c>, <c>female</c> or <c>male</c>.</summary>
    public string DisplayType { get; }

    /// <summary>Spawn time in game seconds, used for wait time statistics.</summary>
    internal double SpawnTimestamp { get; set; }

    internal Elevator? Ride { get; set; }

    internal Floor? WaitingOn { get; set; }

    internal bool RemoveMe { get; set; }

    /// <summary>Seconds left of the walk-into-the-elevator animation.</summary>
    internal double EnterTimer { get; set; }

    /// <summary>Seconds left of the walk-out-of-the-building animation.</summary>
    internal double ExitTimer { get; set; }

    private bool IsBusy => EnterTimer > 0.0 || ExitTimer > 0.0;

    internal void AppearOnFloor(Floor floor, int destinationFloor)
    {
        CurrentFloor = floor.FloorNumber;
        DestinationFloor = destinationFloor;
        WaitingOn = floor;
        floor.AddWaitingPassenger(this);
        PressFloorButton(floor);
    }

    /// <summary>Mirrors <c>User.pressFloorButton</c>: lit call button depends on travel direction.</summary>
    internal void PressFloorButton(Floor floor)
    {
        if (IsDone || WaitingOn is null)
        {
            return;
        }

        if (DestinationFloor < CurrentFloor)
        {
            floor.PressDownButton();
        }
        else
        {
            floor.PressUpButton();
        }
    }

    /// <summary>Mirrors <c>User.elevatorAvailable</c>.</summary>
    internal void TryBoard(Elevator elevator, Floor floor)
    {
        if (IsDone || Ride is not null || IsBusy)
        {
            return;
        }

        if (!elevator.IsSuitableForTravelBetween(CurrentFloor, DestinationFloor))
        {
            return;
        }

        if (elevator.TryAddPassenger(this))
        {
            Ride = elevator;
            if (WaitingOn is { } waitingFloor)
            {
                waitingFloor.RemoveWaitingPassenger(this);
            }

            WaitingOn = null;
            EnterTimer = 1.0;
            return;
        }

        PressFloorButton(floor);
    }

    internal void HandleExit(int floorNumber)
    {
        if (DestinationFloor != floorNumber || Ride is null)
        {
            return;
        }

        var elevator = Ride;
        elevator.RemovePassenger(this);
        Ride = null;
        CurrentFloor = floorNumber;
        IsDone = true;
        ExitTimer = 1.0;
        _errors.Capture(() => ExitedElevator?.Invoke(this));
    }

    internal event Action<Passenger>? ExitedElevator;

    /// <summary>Advances the enter/exit animations. Called once per world step.</summary>
    internal void Update(double dt, Elevator? rideElevator)
    {
        if (EnterTimer > 0.0)
        {
            EnterTimer -= dt;
            if (EnterTimer <= 0.0)
            {
                EnterTimer = 0.0;
                var elevator = Ride ?? rideElevator;
                elevator?.PressFloorButton(DestinationFloor);
            }
        }

        if (ExitTimer > 0.0)
        {
            ExitTimer -= dt;
            if (ExitTimer <= 0.0)
            {
                ExitTimer = 0.0;
                RemoveMe = true;
            }
        }
    }
}
