namespace CSharpElevatorSaga.Engine;

/// <summary>
/// The simulation world: floors, elevators, passengers, spawning and statistics.
/// Port of <c>world.js</c> of the original game.
/// </summary>
public sealed class SimulationWorld
{
    private readonly ErrorSink _errors;
    private readonly Random _random;
    private readonly List<Passenger> _passengers = new();
    private readonly List<Floor> _floors = new();
    private readonly List<Elevator> _elevators = new();

    private double _elapsedSinceSpawn;
    private int _nextPassengerId;

    internal SimulationWorld(LevelOptions options, ErrorSink errors, int? seed = null)
    {
        Options = options;
        _errors = errors;
        _random = new Random(seed ?? options.Seed);

        for (var i = 0; i < options.FloorCount; i++)
        {
            var yPosition = (options.FloorCount - 1 - i) * options.FloorHeight;
            _floors.Add(new Floor(i, yPosition, errors));
        }

        var currentX = 200.0;
        for (var i = 0; i < options.ElevatorCount; i++)
        {
            var elevator = new Elevator(
                i,
                options.FloorCount,
                options.FloorHeight,
                PhysicsConstants.SpeedFloorsPerSecond,
                options.GetCapacity(i),
                currentX,
                errors);

            currentX += 20.0 + elevator.Width;

            elevator.SetFloorPosition(0);
            elevator.ExitAvailable += HandleExitAvailable;
            elevator.EntranceAvailable += HandleEntranceAvailable;
            _elevators.Add(elevator);
        }

        foreach (var floor in _floors)
        {
            floor.UpButtonPressed += HandleButtonRepressing;
            floor.DownButtonPressed += HandleButtonRepressing;
        }

        _elapsedSinceSpawn = options.SpawnRate > 0.0 ? 1.001 / options.SpawnRate : 0.0;
    }

    public LevelOptions Options { get; }

    public IReadOnlyList<Floor> Floors => _floors;

    public IReadOnlyList<Elevator> Elevators => _elevators;

    public IReadOnlyList<Passenger> Passengers => _passengers;

    public double ElapsedTime { get; private set; }

    public int TransportedCount { get; private set; }

    public double TransportedPerSecond { get; private set; }

    public double MaxWaitTime { get; private set; }

    public double AverageWaitTime { get; private set; }

    public int MoveCount { get; private set; }

    /// <summary>Starts idle notifications for every elevator, like <c>world.init()</c>.</summary>
    public void Init()
    {
        foreach (var elevator in _elevators)
        {
            elevator.CheckDestinationQueue();
        }
    }

    public void Update(double dt)
    {
        ElapsedTime += dt;

        if (Options.SpawnRate > 0.0)
        {
            _elapsedSinceSpawn += dt;
            var spawnInterval = 1.0 / Options.SpawnRate;
            while (_elapsedSinceSpawn > spawnInterval)
            {
                _elapsedSinceSpawn -= spawnInterval;
                SpawnPassenger();
            }
        }

        foreach (var elevator in _elevators)
        {
            elevator.Update(dt);
        }

        foreach (var passenger in _passengers)
        {
            passenger.Update(dt, passenger.Ride);
            MaxWaitTime = Math.Max(MaxWaitTime, ElapsedTime - passenger.SpawnTimestamp);
        }

        for (var i = _passengers.Count - 1; i >= 0; i--)
        {
            if (_passengers[i].RemoveMe)
            {
                _floors[_passengers[i].CurrentFloor].RemoveWaitingPassenger(_passengers[i]);
                _passengers.RemoveAt(i);
            }
        }

        RecalculateStats();
    }

    /// <summary>Creates one random passenger and makes them press a floor button.</summary>
    public Passenger SpawnPassenger()    {
        var weight = _random.Next(55, 101);
        var displayType = _random.Next(40) == 0 ? "child" : (_random.Next(2) == 0 ? "female" : "male");
        var passenger = new Passenger(_nextPassengerId++, weight, displayType, _errors);
        passenger.ExitedElevator += HandlePassengerExited;

        var floorCount = Options.FloorCount;
        var currentFloor = _random.Next(2) == 0 ? 0 : _random.Next(floorCount);
        int destinationFloor;
        if (currentFloor == 0)
        {
            destinationFloor = _random.Next(1, floorCount);
        }
        else if (_random.Next(11) == 0 && floorCount > 1)
        {
            destinationFloor = (currentFloor + _random.Next(1, floorCount)) % floorCount;
        }
        else
        {
            destinationFloor = 0;
        }

        if (destinationFloor == currentFloor)
        {
            destinationFloor = currentFloor == 0 ? floorCount - 1 : 0;
        }

        passenger.SpawnTimestamp = ElapsedTime;
        passenger.AppearOnFloor(_floors[currentFloor], destinationFloor);
        _passengers.Add(passenger);
        return passenger;
    }

    /// <summary>Registers a manually created passenger, used by tests and tooling.</summary>
    internal void TrackPassenger(Passenger passenger)
    {
        passenger.ExitedElevator += HandlePassengerExited;
        _passengers.Add(passenger);
    }

    private void HandleExitAvailable(Elevator elevator, int floorNumber)
    {
        // Copy because passengers mutate their own list while leaving.
        var riding = elevator.PassengerList.ToArray();
        foreach (var passenger in riding)
        {
            passenger.HandleExit(floorNumber);
        }
    }

    private void HandleEntranceAvailable(Elevator elevator)
    {
        var floor = _floors[elevator.CurrentFloor];

        // Notify the floor first: overflowing passengers press the button again afterwards.
        floor.ElevatorAvailable(elevator);

        foreach (var passenger in floor.Waiting.ToArray())
        {
            passenger.TryBoard(elevator, floor);
        }
    }

    private void HandleButtonRepressing(IFloor floorInterface)
    {
        var floor = (Floor)floorInterface;
        var isUp = floor.IsUpButtonPressed;
        var isDown = floor.IsDownButtonPressed;
        if (!isUp && !isDown)
        {
            return;
        }

        var count = _elevators.Count;
        if (count == 0)
        {
            return;
        }

        var offset = _random.Next(count);
        for (var i = 0; i < count; i++)
        {
            var elevator = _elevators[(i + offset) % count];
            var headingMatches = (isUp && elevator.GoingUpIndicator) || (isDown && elevator.GoingDownIndicator);
            if (!headingMatches)
            {
                continue;
            }

            var stoppedHere = elevator.CurrentFloor == floor.FloorNumber
                              && elevator.IsOnAFloor
                              && !elevator.IsMoving
                              && !elevator.IsFull;
            if (stoppedHere)
            {
                elevator.GoToFloor(floor.FloorNumber, forceNow: true);
                return;
            }
        }
    }

    private void HandlePassengerExited(Passenger passenger)
    {
        TransportedCount++;
        var wait = ElapsedTime - passenger.SpawnTimestamp;
        MaxWaitTime = Math.Max(MaxWaitTime, wait);
        AverageWaitTime = ((AverageWaitTime * (TransportedCount - 1)) + wait) / TransportedCount;
        RecalculateStats();
    }

    private void RecalculateStats()
    {
        TransportedPerSecond = ElapsedTime > 0.0 ? TransportedCount / ElapsedTime : 0.0;

        var moves = 0;
        foreach (var elevator in _elevators)
        {
            moves += elevator.MoveCount;
        }

        MoveCount = moves;
    }
}
