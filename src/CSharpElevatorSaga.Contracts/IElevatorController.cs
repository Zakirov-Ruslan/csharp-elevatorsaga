namespace CSharpElevatorSaga.Contracts;

/// <summary>
/// The entry point of player code. Implement this interface (or derive from
/// <see cref="ElevatorControllerBase"/>) and the engine will drive it.
/// </summary>
public interface IElevatorController
{
    /// <summary>
    /// Called once when the challenge starts. Set up event handlers here.
    /// </summary>
    void Init(IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors);

    /// <summary>
    /// Called on every simulation step.
    /// </summary>
    /// <param name="dt">Game seconds elapsed since the previous call.</param>
    void Update(double dt, IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors);
}
