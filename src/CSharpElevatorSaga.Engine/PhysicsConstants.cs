namespace CSharpElevatorSaga.Engine;

/// <summary>
/// Port of the physics constants and velocity helpers of the original game.
/// </summary>
internal static class PhysicsConstants
{
    /// <summary>Floors per second a free-running elevator reaches.</summary>
    public const double SpeedFloorsPerSecond = 2.6;

    public const double AccelerationFactor = 2.1;

    public const double DecelerationFactor = 2.6;

    public const double Epsilon = 0.00001;

    /// <summary>Seconds the elevator stays busy at a floor so passengers can board.</summary>
    public const double FloorDwellSeconds = 1.0;

    /// <summary>Simulation step limit used for substeps.</summary>
    public const double MaxStepSeconds = 1.0 / 60.0;

    public static bool EpsilonEquals(double a, double b) => Math.Abs(a - b) < Epsilon;

    /// <summary>Distance needed to reach <paramref name="targetSpeed"/> with the given acceleration.</summary>
    public static double DistanceNeededToAchieveSpeed(double currentSpeed, double targetSpeed, double acceleration) =>
        ((targetSpeed * targetSpeed) - (currentSpeed * currentSpeed)) / (2.0 * acceleration);

    public static double AccelerationNeededToAchieveChangeDistance(double currentSpeed, double targetSpeed, double distance) =>
        0.5 * (((targetSpeed * targetSpeed) - (currentSpeed * currentSpeed)) / distance);
}
