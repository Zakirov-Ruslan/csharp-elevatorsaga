namespace CSharpElevatorSaga.Engine;

/// <summary>
/// Outcome of evaluating a challenge condition on the current world state.
/// </summary>
public enum ChallengeStatus
{
    Running = 0,
    Succeeded = 1,
    Failed = 2,
}

/// <summary>
/// A success condition, ported from <c>challenges.js</c> of the original game.
/// </summary>
public sealed class ChallengeCondition
{
    private readonly Func<SimulationWorld, ChallengeStatus> _evaluate;

    private ChallengeCondition(string description, Func<SimulationWorld, ChallengeStatus> evaluate)
    {
        Description = description;
        _evaluate = evaluate;
    }

    public string Description { get; }

    public ChallengeStatus Evaluate(SimulationWorld world) => _evaluate(world);

    public static ChallengeCondition TransportCountWithinTime(int userCount, double timeLimit) =>
        new(
            $"Transport {userCount} people in {timeLimit:0} seconds or less",
            world =>
            {
                if (world.ElapsedTime < timeLimit && world.TransportedCount < userCount)
                {
                    return ChallengeStatus.Running;
                }

                return world.ElapsedTime <= timeLimit && world.TransportedCount >= userCount
                    ? ChallengeStatus.Succeeded
                    : ChallengeStatus.Failed;
            });

    public static ChallengeCondition TransportCountWithMaxWaitTime(int userCount, double maxWaitTime) =>
        new(
            $"Transport {userCount} people and let no one wait more than {maxWaitTime:0.0} seconds",
            world =>
            {
                if (world.MaxWaitTime < maxWaitTime && world.TransportedCount < userCount)
                {
                    return ChallengeStatus.Running;
                }

                return world.MaxWaitTime <= maxWaitTime && world.TransportedCount >= userCount
                    ? ChallengeStatus.Succeeded
                    : ChallengeStatus.Failed;
            });

    public static ChallengeCondition TransportCountWithinTimeWithMaxWaitTime(
        int userCount,
        double timeLimit,
        double maxWaitTime) =>
        new(
            $"Transport {userCount} people in {timeLimit:0} seconds or less and let no one wait more than {maxWaitTime:0.0} seconds",
            world =>
            {
                if (world.ElapsedTime < timeLimit && world.MaxWaitTime < maxWaitTime && world.TransportedCount < userCount)
                {
                    return ChallengeStatus.Running;
                }

                return world.ElapsedTime <= timeLimit && world.MaxWaitTime <= maxWaitTime && world.TransportedCount >= userCount
                    ? ChallengeStatus.Succeeded
                    : ChallengeStatus.Failed;
            });

    public static ChallengeCondition TransportCountWithinMoves(int userCount, int moveLimit) =>
        new(
            $"Transport {userCount} people using {moveLimit} elevator moves or less",
            world =>
            {
                if (world.MoveCount < moveLimit && world.TransportedCount < userCount)
                {
                    return ChallengeStatus.Running;
                }

                return world.MoveCount <= moveLimit && world.TransportedCount >= userCount
                    ? ChallengeStatus.Succeeded
                    : ChallengeStatus.Failed;
            });

    public static ChallengeCondition PerpetualDemo() =>
        new("Perpetual demo", _ => ChallengeStatus.Running);
}
