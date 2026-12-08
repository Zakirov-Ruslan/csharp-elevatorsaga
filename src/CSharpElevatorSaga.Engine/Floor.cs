namespace CSharpElevatorSaga.Engine;

/// <summary>
/// One floor of the building. Port of <c>floor.js</c>.
/// </summary>
public sealed class Floor : IFloor
{
    private readonly ErrorSink _errors;
    private readonly List<Passenger> _waiting = new();

    internal Floor(int level, double yPosition, ErrorSink errors)
    {
        FloorNumber = level;
        YPosition = yPosition;
        _errors = errors;
    }

    public int FloorNumber { get; }

    public bool IsUpButtonPressed { get; private set; }

    public bool IsDownButtonPressed { get; private set; }

    public IReadOnlyList<IPassenger> WaitingPassengers => _waiting;

    /// <summary>Screen position of the floor, growing downwards like in the original game.</summary>
    public double YPosition { get; }

    public event Action<IFloor>? UpButtonPressed;

    public event Action<IFloor>? DownButtonPressed;

    internal IReadOnlyList<Passenger> Waiting => _waiting;

    internal void AddWaitingPassenger(Passenger passenger) => _waiting.Add(passenger);

    internal void RemoveWaitingPassenger(Passenger passenger) => _waiting.Remove(passenger);

    internal void PressUpButton()
    {
        var wasPressed = IsUpButtonPressed;
        IsUpButtonPressed = true;
        if (!wasPressed)
        {
            _errors.Capture(() => UpButtonPressed?.Invoke(this));
        }
    }

    internal void PressDownButton()
    {
        var wasPressed = IsDownButtonPressed;
        IsDownButtonPressed = true;
        if (!wasPressed)
        {
            _errors.Capture(() => DownButtonPressed?.Invoke(this));
        }
    }

    /// <summary>Clears the call buttons that this elevator is willing to serve.</summary>
    internal void ElevatorAvailable(Elevator elevator)
    {
        if (elevator.GoingUpIndicator && IsUpButtonPressed)
        {
            IsUpButtonPressed = false;
        }

        if (elevator.GoingDownIndicator && IsDownButtonPressed)
        {
            IsDownButtonPressed = false;
        }
    }
}
