namespace CSharpElevatorSaga.Engine;

/// <summary>A level: its options plus the condition required to win.</summary>
public sealed class Level
{
    public Level(int number, LevelOptions options, ChallengeCondition condition)
    {
        Number = number;
        Options = options;
        Condition = condition;
    }

    public int Number { get; }

    public LevelOptions Options { get; }

    public ChallengeCondition Condition { get; }
}

/// <summary>Level definitions ported one-to-one from <c>challenges.js</c>.</summary>
public static class LevelCatalog
{
    public static IReadOnlyList<Level> All { get; } = new[]
    {
        Create(1, new LevelOptions { FloorCount = 3, ElevatorCount = 1, SpawnRate = 0.3 },
            ChallengeCondition.TransportCountWithinTime(15, 60)),
        Create(2, new LevelOptions { FloorCount = 5, ElevatorCount = 1, SpawnRate = 0.4 },
            ChallengeCondition.TransportCountWithinTime(20, 60)),
        Create(3, new LevelOptions { FloorCount = 5, ElevatorCount = 1, SpawnRate = 0.5, ElevatorCapacities = new[] { 6 } },
            ChallengeCondition.TransportCountWithinTime(23, 60)),
        Create(4, new LevelOptions { FloorCount = 8, ElevatorCount = 2, SpawnRate = 0.6 },
            ChallengeCondition.TransportCountWithinTime(28, 60)),
        Create(5, new LevelOptions { FloorCount = 6, ElevatorCount = 4, SpawnRate = 1.7 },
            ChallengeCondition.TransportCountWithinTime(100, 68)),
        Create(6, new LevelOptions { FloorCount = 4, ElevatorCount = 2, SpawnRate = 0.8 },
            ChallengeCondition.TransportCountWithinMoves(40, 60)),
        Create(7, new LevelOptions { FloorCount = 3, ElevatorCount = 3, SpawnRate = 3.0 },
            ChallengeCondition.TransportCountWithinMoves(100, 63)),
        Create(8, new LevelOptions { FloorCount = 6, ElevatorCount = 2, SpawnRate = 0.4, ElevatorCapacities = new[] { 5 } },
            ChallengeCondition.TransportCountWithMaxWaitTime(50, 21)),
        Create(9, new LevelOptions { FloorCount = 7, ElevatorCount = 3, SpawnRate = 0.6 },
            ChallengeCondition.TransportCountWithMaxWaitTime(50, 20)),
        Create(10, new LevelOptions { FloorCount = 13, ElevatorCount = 2, SpawnRate = 1.1, ElevatorCapacities = new[] { 4, 10 } },
            ChallengeCondition.TransportCountWithinTime(50, 70)),
        Create(11, new LevelOptions { FloorCount = 9, ElevatorCount = 5, SpawnRate = 1.1 },
            ChallengeCondition.TransportCountWithMaxWaitTime(60, 19)),
        Create(12, new LevelOptions { FloorCount = 9, ElevatorCount = 5, SpawnRate = 1.1 },
            ChallengeCondition.TransportCountWithMaxWaitTime(80, 17)),
        Create(13, new LevelOptions { FloorCount = 9, ElevatorCount = 5, SpawnRate = 1.1, ElevatorCapacities = new[] { 5 } },
            ChallengeCondition.TransportCountWithMaxWaitTime(100, 15)),
        Create(14, new LevelOptions { FloorCount = 9, ElevatorCount = 5, SpawnRate = 1.0, ElevatorCapacities = new[] { 6 } },
            ChallengeCondition.TransportCountWithMaxWaitTime(110, 15)),
        Create(15, new LevelOptions { FloorCount = 8, ElevatorCount = 6, SpawnRate = 0.9 },
            ChallengeCondition.TransportCountWithMaxWaitTime(120, 14)),
        Create(16, new LevelOptions { FloorCount = 12, ElevatorCount = 4, SpawnRate = 1.4, ElevatorCapacities = new[] { 5, 10 } },
            ChallengeCondition.TransportCountWithinTime(70, 80)),
        Create(17, new LevelOptions { FloorCount = 21, ElevatorCount = 5, SpawnRate = 1.9, ElevatorCapacities = new[] { 10 } },
            ChallengeCondition.TransportCountWithinTime(110, 80)),
        Create(18, new LevelOptions { FloorCount = 21, ElevatorCount = 8, SpawnRate = 1.5, ElevatorCapacities = new[] { 6, 8 } },
            ChallengeCondition.TransportCountWithinTimeWithMaxWaitTime(2675, 1800, 45)),
        Create(19, new LevelOptions { FloorCount = 21, ElevatorCount = 8, SpawnRate = 1.5, ElevatorCapacities = new[] { 6, 8 } },
            ChallengeCondition.PerpetualDemo()),
    };

    public static Level Get(int number) =>
        All.FirstOrDefault(level => level.Number == number)
        ?? throw new ArgumentOutOfRangeException(nameof(number), number, "Unknown level.");

    private static Level Create(int number, LevelOptions options, ChallengeCondition condition) =>
        new(number, options, condition);
}
