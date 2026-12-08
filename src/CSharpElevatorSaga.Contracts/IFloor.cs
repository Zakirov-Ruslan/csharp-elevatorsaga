namespace CSharpElevatorSaga.Contracts;

/// <summary>
/// One floor of the building, as seen by player code.
/// </summary>
public interface IFloor
{
    /// <summary>Zero based floor number.</summary>
    int FloorNumber { get; }

    /// <summary>True while the "up" call button on this floor is lit.</summary>
    bool IsUpButtonPressed { get; }

    /// <summary>True while the "down" call button on this floor is lit.</summary>
    bool IsDownButtonPressed { get; }

    /// <summary>Passengers waiting on this floor.</summary>
    IReadOnlyList<IPassenger> WaitingPassengers { get; }

    /// <summary>Raised when someone pressed the up button on this floor.</summary>
    event Action<IFloor>? UpButtonPressed;

    /// <summary>Raised when someone pressed the down button on this floor.</summary>
    event Action<IFloor>? DownButtonPressed;
}
