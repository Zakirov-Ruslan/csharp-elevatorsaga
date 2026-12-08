using CSharpElevatorSaga.Engine;
using System.Text.Json;
using Xunit;

namespace CSharpElevatorSaga.Engine.Tests;

/// <summary>
/// End-to-end behaviour of the world loop: spawning, boarding, delivering and challenges.
/// </summary>
public class SimulationWorldTests
{
    [Fact]
    public void SpawnedPassengerPressesTheCallButtonInTheTravelDirection()
    {
        var runner = CreateRunner(floorCount: 5);
        var world = runner.World;

        var passenger = world.SpawnPassenger();
        var floor = world.Floors[passenger.CurrentFloor];

        if (passenger.DestinationFloor > passenger.CurrentFloor)
        {
            Assert.True(floor.IsUpButtonPressed);
        }
        else
        {
            Assert.True(floor.IsDownButtonPressed);
        }
    }

    [Fact]
    public void FreshLevelSerializesAsAnEmptyLayoutPreview()
    {
        var runner = new SimulationRunner(
            new LevelOptions { FloorCount = 5, ElevatorCount = 2, SpawnRate = 4.0, ElevatorCapacities = new[] { 4, 6 } },
            ChallengeCondition.PerpetualDemo(),
            seed: 11);

        var state = JsonDocument.Parse(SimulationStateWriter.WriteJson(runner)).RootElement;

        Assert.Equal(5, state.GetProperty("floors").GetArrayLength());
        Assert.Equal(2, state.GetProperty("elevators").GetArrayLength());
        Assert.Equal(0.0, state.GetProperty("elapsed").GetDouble());
        Assert.All(
            state.GetProperty("floors").EnumerateArray(),
            floor => Assert.Empty(floor.GetProperty("waiting").EnumerateArray()));
        Assert.All(
            state.GetProperty("elevators").EnumerateArray(),
            elevator => Assert.Empty(elevator.GetProperty("passengers").EnumerateArray()));
    }

    [Fact]
    public void PassengerArrivesAtDestinationAndIsCounted()
    {
        var runner = CreateRunner(floorCount: 4, spawnRate: 0.0);
        var world = runner.World;
        var elevator = world.Elevators[0];
        var controller = new GoToRequestedFloorsController();
        runner.AttachController(controller);

        var passenger = AddPassengerOnFloor(world, floorNumber: 0, destinationFloor: 2);
        controller.Request(elevator, 2);

        RunUntil(runner, () => world.TransportedCount == 1, maxSeconds: 60);

        Assert.Equal(1, world.TransportedCount);
        Assert.True(passenger.IsDone);
        Assert.Equal(2, passenger.CurrentFloor);
        Assert.Empty(elevator.Passengers);
    }

    [Fact]
    public void ElevatorCapacityLimitsBoarding()
    {
        var runner = new SimulationRunner(
            new LevelOptions { FloorCount = 4, ElevatorCount = 1, SpawnRate = 0.0, ElevatorCapacities = new[] { 2 } },
            ChallengeCondition.PerpetualDemo(),
            seed: 5);

        var world = runner.World;
        var elevator = world.Elevators[0];
        var controller = new GoToRequestedFloorsController();
        runner.AttachController(controller);

        AddPassengerOnFloor(world, 0, 3);
        AddPassengerOnFloor(world, 0, 3);
        AddPassengerOnFloor(world, 0, 3);

        controller.Request(elevator, 3);
        RunUntil(runner, () => elevator.Passengers.Count == 2, maxSeconds: 60);

        Assert.Equal(2, elevator.Passengers.Count);
    }

    [Fact]
    public void BoardingRemovesPassengerFromTheFloorQueue()
    {
        var runner = CreateRunner(floorCount: 3);
        var world = runner.World;
        var elevator = world.Elevators[0];
        var controller = new GoToRequestedFloorsController();
        runner.AttachController(controller);

        AddPassengerOnFloor(world, 0, 2);
        controller.Request(elevator, 2);

        RunUntil(runner, () => elevator.Passengers.Count == 1, maxSeconds: 30);
        Assert.Empty(world.Floors[0].WaitingPassengers);

        RunUntil(runner, () => world.TransportedCount == 1, maxSeconds: 60);
        Assert.All(world.Floors, floor => Assert.Empty(floor.WaitingPassengers));
    }

    [Fact]
    public void PassengerStaysOnTheFloorWhenDirectionIndicatorsAreOff()
    {
        var runner = CreateRunner(floorCount: 3);
        var world = runner.World;
        var elevator = world.Elevators[0];
        var controller = new IndicatorOffController();
        runner.AttachController(controller);

        var passenger = AddPassengerOnFloor(world, 0, 2);
        controller.Request(elevator, 2);

        RunUntil(runner, () => elevator.CurrentFloor == 2 && !elevator.IsMoving, maxSeconds: 30);

        Assert.Empty(elevator.Passengers);
        Assert.False(passenger.IsDone);
        Assert.Contains(passenger, world.Floors[0].WaitingPassengers);
    }

    [Fact]
    public void PassengerCodeErrorPausesTheSimulation()
    {
        var runner = CreateRunner(floorCount: 4);
        runner.AttachController(new ThrowingController());

        runner.Start();
        runner.Advance(1.0 / 60.0);

        Assert.NotNull(runner.UserCodeError);
        Assert.True(runner.IsPaused);
    }

    [Fact]
    public void ChallengeSucceedsWhenEnoughPassengersAreTransported()
    {
        var options = new LevelOptions { FloorCount = 3, ElevatorCount = 1, SpawnRate = 0.0 };
        var runner = new SimulationRunner(options, ChallengeCondition.TransportCountWithinTime(1, 60), seed: 7);
        var world = runner.World;
        var elevator = world.Elevators[0];
        var controller = new GoToRequestedFloorsController();
        runner.AttachController(controller);

        AddPassengerOnFloor(world, 0, 1);
        controller.Request(elevator, 1);

        RunUntil(runner, () => runner.HasEnded, maxSeconds: 120);

        Assert.Equal(ChallengeStatus.Succeeded, runner.Status);
    }

    [Fact]
    public void ChallengeFailsWhenTimeRunsOut()
    {
        var options = new LevelOptions { FloorCount = 4, ElevatorCount = 1, SpawnRate = 0.0 };
        var runner = new SimulationRunner(options, ChallengeCondition.TransportCountWithinTime(5, 1.0), seed: 3);
        runner.AttachController(new IdleController());
        runner.Start();

        for (var i = 0; i < 600 && !runner.HasEnded; i++)
        {
            runner.Advance(1.0 / 60.0);
        }

        Assert.Equal(ChallengeStatus.Failed, runner.Status);
    }

    [Fact]
    public void StatePayloadContainsFloorsAndElevators()
    {
        var runner = CreateRunner(floorCount: 5, elevatorCount: 2);
        runner.AttachController(new GoToRequestedFloorsController());
        runner.Start();

        var json = SimulationStateWriter.WriteJson(runner);

        Assert.Contains("\"floors\":[", json);
        Assert.Contains("\"elevators\":[", json);
        Assert.Contains("\"challenge\":\"running\"", json);

        using var document = System.Text.Json.JsonDocument.Parse(json);
        Assert.Equal(5, document.RootElement.GetProperty("floors").GetArrayLength());
        Assert.Equal(2, document.RootElement.GetProperty("elevators").GetArrayLength());
    }

    private static SimulationRunner CreateRunner(int floorCount, int elevatorCount = 1, double spawnRate = 0.0)
    {
        var options = new LevelOptions
        {
            FloorCount = floorCount,
            ElevatorCount = elevatorCount,
            SpawnRate = spawnRate,
        };

        return new SimulationRunner(options, ChallengeCondition.PerpetualDemo(), seed: 42);
    }

    private static Passenger AddPassengerOnFloor(SimulationWorld world, int floorNumber, int destinationFloor)
    {
        var passenger = new Passenger(world.Passengers.Count, 80, "male", new ErrorSink());
        passenger.SpawnTimestamp = world.ElapsedTime;
        passenger.AppearOnFloor(world.Floors[floorNumber], destinationFloor);
        world.TrackPassenger(passenger);
        return passenger;
    }

    private static void RunUntil(SimulationRunner runner, Func<bool> condition, double maxSeconds)
    {
        var steps = (int)(maxSeconds * 60);
        for (var i = 0; i < steps && !condition(); i++)
        {
            runner.Advance(1.0 / 60.0);
            if (runner.HasEnded)
            {
                break;
            }
        }

        Assert.True(condition(), "Condition was not met within the simulated time budget.");
    }

    private sealed class GoToRequestedFloorsController : IElevatorController
    {
        private readonly List<int> _requests = new();

        public void Request(IElevator elevator, int floorNumber) => _requests.Add(floorNumber);

        public void Init(IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
        {
            foreach (var elevator in elevators)
            {
                elevator.FloorButtonPressed += (e, floorNumber) => e.GoToFloor(floorNumber);
            }
        }

        public void Update(double dt, IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
        {
            foreach (var floorNumber in _requests)
            {
                elevators[0].GoToFloor(floorNumber);
            }

            _requests.Clear();
        }
    }

    private sealed class IndicatorOffController : IElevatorController
    {
        private readonly List<int> _requests = new();

        public void Request(IElevator elevator, int floorNumber) => _requests.Add(floorNumber);

        public void Init(IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
        {
            foreach (var elevator in elevators)
            {
                elevator.GoingUpIndicator = false;
                elevator.GoingDownIndicator = false;
            }
        }

        public void Update(double dt, IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
        {
            foreach (var floorNumber in _requests)
            {
                elevators[0].GoToFloor(floorNumber);
            }

            _requests.Clear();
        }
    }

    private sealed class IdleController : IElevatorController
    {
        public void Init(IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
        {
        }

        public void Update(double dt, IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
        {
        }
    }

    private sealed class ThrowingController : IElevatorController
    {
        public void Init(IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors)
        {
        }

        public void Update(double dt, IReadOnlyList<IElevator> elevators, IReadOnlyList<IFloor> floors) =>
            throw new InvalidOperationException("boom");
    }
}

