namespace CSharpElevatorSaga.Engine;

/// <summary>
/// Tunable parameters of a level. Mirrors the <c>options</c> object of the original game.
/// </summary>
public sealed class LevelOptions
{
    public const double DefaultFloorHeight = 50.0;
    public const double DefaultSpawnRate = 0.5;

    public int FloorCount { get; init; } = 4;

    public int ElevatorCount { get; init; } = 2;

    public double SpawnRate { get; init; } = DefaultSpawnRate;

    public double FloorHeight { get; init; } = DefaultFloorHeight;

    /// <summary>
    /// Capacity per elevator, cycled when there are more elevators than entries.
    /// An empty list means every elevator has 4 seats.
    /// </summary>
    public IReadOnlyList<int> ElevatorCapacities { get; init; } = Array.Empty<int>();

    /// <summary>Optional seed to make a run reproducible.</summary>
    public int Seed { get; init; } = 0;

    public int GetCapacity(int elevatorIndex)
    {
        if (ElevatorCapacities.Count == 0)
        {
            return 4;
        }

        return ElevatorCapacities[elevatorIndex % ElevatorCapacities.Count];
    }
}
