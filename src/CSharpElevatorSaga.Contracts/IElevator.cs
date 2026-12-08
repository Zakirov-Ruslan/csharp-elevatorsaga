namespace CSharpElevatorSaga.Contracts;

/// <summary>
/// One elevator, as seen by player code. Every member mirrors a member of the
/// <c>elevator</c> object in the original Elevator Saga JavaScript API.
/// </summary>
public interface IElevator
{
    /// <summary>Zero based index of this elevator in the level.</summary>
    int Index { get; }

    /// <summary>
    /// Rounded floor number the elevator currently is on. It does not imply that
    /// the elevator is standing still.
    /// </summary>
    int CurrentFloor { get; }

    /// <summary>Maximum number of passengers that fit at the same time.</summary>
    int MaxPassengerCount { get; }

    /// <summary>
    /// Current load, <c>0.0</c> when empty and <c>1.0</c> when physically full.
    /// Depends on passenger weights so it is not an exact passenger count.
    /// </summary>
    double LoadFactor { get; }

    /// <summary>
    /// Direction the elevator is currently moving toward.
    /// Assigning to the queue does not change it - use <see cref="GoToFloor"/>.
    /// </summary>
    ElevatorDirection DestinationDirection { get; }

    /// <summary>
    /// Indicator state that decides which passengers will board. Turning it off
    /// makes passengers heading up ignore this elevator.
    /// </summary>
    bool GoingUpIndicator { get; set; }

    /// <inheritdoc cref="GoingUpIndicator"/>
    bool GoingDownIndicator { get; set; }

    /// <summary>
    /// Mutable destination queue: the floor numbers this elevator is scheduled to visit.
    /// Modifying it has no effect until <see cref="CheckDestinationQueue"/> is called.
    /// </summary>
    IList<int> DestinationQueue { get; }

    /// <summary>Passengers currently riding this elevator.</summary>
    IReadOnlyList<IPassenger> Passengers { get; }

    /// <summary>
    /// Queue a destination. With <paramref name="forceNow"/> the floor is placed at the
    /// front of the queue, otherwise at the back. Duplicates of the adjacent queued
    /// floor are ignored.
    /// </summary>
    void GoToFloor(int floorNumber, bool forceNow = false);

    /// <summary>
    /// Clear the destination queue and stop the elevator. It will not snap to a floor,
    /// so passengers on board will normally not get out.
    /// </summary>
    void Stop();

    /// <summary>Re-evaluate the destination queue after modifying it manually.</summary>
    void CheckDestinationQueue();

    /// <summary>Floors whose buttons inside this elevator are currently lit.</summary>
    IReadOnlyList<int> GetPressedFloors();

    /// <summary>Raised when the destination queue is empty and the elevator is doing nothing.</summary>
    event Action<IElevator>? Idle;

    /// <summary>Raised when a passenger pressed a floor button inside this elevator.</summary>
    event Action<IElevator, int>? FloorButtonPressed;

    /// <summary>
    /// Raised just before the elevator passes a floor it is not stopping at.
    /// Not raised for the destination floor.
    /// </summary>
    event Action<IElevator, int, ElevatorDirection>? PassingFloor;

    /// <summary>Raised when the elevator has arrived at and stopped at a floor.</summary>
    event Action<IElevator, int>? StoppedAtFloor;
}
