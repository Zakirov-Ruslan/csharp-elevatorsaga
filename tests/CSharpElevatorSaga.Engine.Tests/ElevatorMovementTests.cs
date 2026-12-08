using CSharpElevatorSaga.Engine;
using Xunit;

namespace CSharpElevatorSaga.Engine.Tests;

/// <summary>
/// Deterministic physics tests. They never spawn passengers, so they isolate the elevator
/// movement model that was ported from <c>elevator.js</c>.
/// </summary>
public class ElevatorMovementTests
{
    private static SimulationRunner CreateQuietRunner(int floorCount = 6, int elevatorCount = 1, double spawnRate = 0.0)
    {
        var options = new LevelOptions
        {
            FloorCount = floorCount,
            ElevatorCount = elevatorCount,
            SpawnRate = spawnRate,
        };

        var runner = new SimulationRunner(options, ChallengeCondition.PerpetualDemo(), seed: 1);
        runner.AttachController(new NoOpController());
        return runner;
    }

    [Fact]
    public void ElevatorStartsOnGroundFloorAndIdleAtStart()
    {
        var runner = CreateQuietRunner();
        var elevator = runner.World.Elevators[0];

        Assert.Equal(0, elevator.CurrentFloor);
        Assert.Equal(0.0, elevator.VelocityY);
        Assert.False(elevator.IsMoving);
        Assert.True(elevator.IsOnAFloor);
    }

    [Fact]
    public void ElevatorAcceleratesAndStopsExactlyOnRequestedFloor()
    {
        var runner = CreateQuietRunner();
        var elevator = runner.World.Elevators[0];
        runner.Start();

        elevator.GoToFloor(4);

        var ticks = 0;
        while (ticks < 600 && elevator.ExactCurrentFloor < 3.999)
        {
            runner.World.Update(1.0 / 60.0);
            ticks++;
        }

        Assert.True(ticks < 600, "The elevator did not reach floor 4 in 10 game seconds.");
        Assert.Equal(4, elevator.CurrentFloor);
        Assert.Equal(elevator.YPosOfFloor(4), elevator.Y, precision: 6);
        Assert.Equal(0.0, elevator.VelocityY);
    }

    [Fact]
    public void ElevatorNeverExceedsItsMaximumSpeed()
    {
        var runner = CreateQuietRunner(floorCount: 21);
        var elevator = runner.World.Elevators[0];
        runner.Start();

        elevator.GoToFloor(20);

        var maxObserved = 0.0;
        for (var i = 0; i < 2000 && elevator.IsMoving; i++)
        {
            runner.World.Update(1.0 / 60.0);
            maxObserved = Math.Max(maxObserved, Math.Abs(elevator.VelocityY));
        }

        // Matches the original game: speed is clamped at the start of a step, so a single
        // step can overshoot by at most one acceleration increment.
        var allowedOvershoot = elevator.MaxSpeed + (elevator.Acceleration * 1.0 / 60.0) + 1e-9;
        Assert.True(maxObserved <= allowedOvershoot, $"Velocity {maxObserved} exceeded {allowedOvershoot}.");
        Assert.Equal(20, elevator.CurrentFloor);
    }

    [Fact]
    public void DestinationQueueIsConsumedInOrderAndIdleFiresOnce()
    {
        var runner = CreateQuietRunner();
        var elevator = runner.World.Elevators[0];
        var idleCount = 0;
        elevator.Idle += _ => idleCount++;
        runner.Start();

        elevator.GoToFloor(2);
        elevator.GoToFloor(5);

        Assert.Equal(new[] { 2, 5 }, elevator.DestinationQueue.ToArray());

        for (var i = 0; i < 3000 && (elevator.IsMoving || elevator.DestinationQueue.Count > 0); i++)
        {
            runner.World.Update(1.0 / 60.0);
        }

        Assert.Equal(5, elevator.CurrentFloor);
        Assert.Empty(elevator.DestinationQueue);
        Assert.True(idleCount >= 1, "Idle event should fire once the queue is drained.");
    }

    [Fact]
    public void ForceNowJumpsTheQueueButKeepsTheRemainingDestinations()
    {
        var runner = CreateQuietRunner();
        var elevator = runner.World.Elevators[0];
        runner.Start();

        elevator.GoToFloor(5);
        elevator.GoToFloor(1, forceNow: true);

        Assert.Equal(new[] { 1, 5 }, elevator.DestinationQueue.ToArray());

        for (var i = 0; i < 3000 && (elevator.IsMoving || elevator.DestinationQueue.Count > 0); i++)
        {
            runner.World.Update(1.0 / 60.0);
        }

        Assert.Equal(5, elevator.CurrentFloor);
    }

    [Fact]
    public void DuplicateAdjacentDestinationIsIgnored()
    {
        var runner = CreateQuietRunner();
        var elevator = runner.World.Elevators[0];
        runner.Start();

        elevator.GoToFloor(3);
        elevator.GoToFloor(3);

        Assert.Single(elevator.DestinationQueue);
    }

    [Fact]
    public void OutOfRangeFloorNumbersAreClamped()
    {
        var runner = CreateQuietRunner(floorCount: 4);
        var elevator = runner.World.Elevators[0];
        runner.Start();

        elevator.GoToFloor(99);
        Assert.Equal(3, elevator.DestinationQueue[0]);

        elevator.DestinationQueue.Clear();
        elevator.GoToFloor(-5);
        Assert.Equal(0, elevator.DestinationQueue[0]);
    }

    [Fact]
    public void IndicatorsGateWhichPassengersBoard()
    {
        var runner = CreateQuietRunner(floorCount: 4);
        var elevator = runner.World.Elevators[0];

        // Both indicators start enabled, so the elevator serves travel in either direction.
        Assert.True(elevator.IsSuitableForTravelBetween(0, 2));
        Assert.True(elevator.IsSuitableForTravelBetween(2, 0));

        elevator.GoingUpIndicator = false;
        Assert.False(elevator.IsSuitableForTravelBetween(0, 2));
        Assert.True(elevator.IsSuitableForTravelBetween(2, 0));

        elevator.GoingUpIndicator = true;
        elevator.GoingDownIndicator = false;
        Assert.True(elevator.IsSuitableForTravelBetween(0, 2));
        Assert.False(elevator.IsSuitableForTravelBetween(2, 0));
    }

    private sealed class NoOpController : IElevatorController
    {
        public void Init(IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
        {
        }

        public void Update(double dt, IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
        {
        }
    }
}



