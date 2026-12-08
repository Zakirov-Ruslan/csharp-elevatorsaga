namespace CSharpElevatorSaga.Contracts;

/// <summary>
/// A single person in the simulation. Passengers are data only - the engine decides
/// when they enter and leave elevators.
/// </summary>
public interface IPassenger
{
    /// <summary>Relative weight of the passenger, 0-100. Summed up by <see cref="IElevator.LoadFactor"/>.</summary>
    double Weight { get; }

    /// <summary>Floor the passenger is currently standing on, or the elevator floor they are riding in.</summary>
    int CurrentFloor { get; }

    /// <summary>Floor the passenger wants to reach.</summary>
    int DestinationFloor { get; }

    /// <summary>True once the passenger has left the building.</summary>
    bool IsDone { get; }
}
