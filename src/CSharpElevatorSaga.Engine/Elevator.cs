namespace CSharpElevatorSaga.Engine;

/// <summary>
/// One elevator: movement physics plus the destination-queue facade that player code sees.
/// Port of <c>elevator.js</c> and <c>interfaces.js</c> of the original game.
/// </summary>
public sealed class Elevator : IElevator
{
    private readonly ErrorSink _errors;
    private readonly int _floorCount;
    private readonly double _floorHeight;
    private readonly bool[] _buttonStates;
    private readonly List<Passenger> _passengers = new();
    private readonly List<int> _destinationQueue = new();

    private double _destinationDwellSeconds;

    internal Elevator(
        int index,
        int floorCount,
        double floorHeight,
        double speedFloorsPerSecond,
        int maxUsers,
        double xPosition,
        ErrorSink errors)
    {
        Index = index;
        _floorCount = floorCount;
        _floorHeight = floorHeight;
        _errors = errors;
        MaxPassengerCount = maxUsers;
        XPosition = xPosition;

        Acceleration = floorHeight * PhysicsConstants.AccelerationFactor;
        Deceleration = floorHeight * PhysicsConstants.DecelerationFactor;
        MaxSpeed = floorHeight * speedFloorsPerSecond;

        _buttonStates = new bool[floorCount];
        DestinationY = YPosOfFloor(0);
        PreviousTruncFutureFloorIfStopped = 0;
    }

    public int Index { get; }

    public int CurrentFloor { get; private set; }

    public int MaxPassengerCount { get; }

    public double LoadFactor
    {
        get
        {
            var load = 0.0;
            foreach (var passenger in _passengers)
            {
                load += passenger.Weight;
            }

            return load / (MaxPassengerCount * 100.0);
        }
    }

    public ElevatorDirection DestinationDirection =>
        PhysicsConstants.EpsilonEquals(DestinationY, Y)
            ? ElevatorDirection.Stopped
            : DestinationY > Y ? ElevatorDirection.Down : ElevatorDirection.Up;

    public bool GoingUpIndicator { get; set; } = true;

    public bool GoingDownIndicator { get; set; } = true;

    public IList<int> DestinationQueue => _destinationQueue;

    public IReadOnlyList<IPassenger> Passengers => _passengers;

    public event Action<IElevator>? Idle;

    public event Action<IElevator, int>? FloorButtonPressed;

    public event Action<IElevator, int, ElevatorDirection>? PassingFloor;

    public event Action<IElevator, int>? StoppedAtFloor;

    /// <summary>Horizontal position on screen, in the original game's units.</summary>
    public double XPosition { get; }

    public double Width => MaxPassengerCount * 10.0;

    /// <summary>Vertical position: grows downwards, floor 0 is at the bottom.</summary>
    public double Y { get; private set; }

    public double VelocityY { get; private set; }

    public double DestinationY { get; private set; }

    public bool IsMoving { get; private set; }

    public int MoveCount { get; private set; }

    public double Acceleration { get; }

    public double Deceleration { get; }

    public double MaxSpeed { get; }

    public int PreviousTruncFutureFloorIfStopped { get; private set; }

    /// <summary>Elevator is busy dwelling at a floor; queue changes must wait.</summary>
    public bool IsBusy => _destinationDwellSeconds > 0.0;

    /// <summary>Raised so passengers whose destination this is may leave the elevator.</summary>
    internal event Action<Elevator, int>? ExitAvailable;

    /// <summary>Raised so waiting passengers may board and floor call buttons may be cleared.</summary>
    internal event Action<Elevator>? EntranceAvailable;

    internal IReadOnlyList<Passenger> PassengerList => _passengers;

    public void GoToFloor(int floorNumber, bool forceNow = false)
    {
        floorNumber = Math.Clamp(floorNumber, 0, _floorCount - 1);

        if (_destinationQueue.Count > 0)
        {
            var adjacent = forceNow ? _destinationQueue[0] : _destinationQueue[^1];
            if (PhysicsConstants.EpsilonEquals(floorNumber, adjacent))
            {
                return;
            }
        }

        if (forceNow)
        {
            _destinationQueue.Insert(0, floorNumber);
        }
        else
        {
            _destinationQueue.Add(floorNumber);
        }

        CheckDestinationQueue();
    }

    public void Stop()
    {
        _destinationQueue.Clear();
        if (!IsBusy)
        {
            MoveToDestination(ExactFutureFloorIfStopped);
        }
    }

    public void CheckDestinationQueue()
    {
        if (IsBusy)
        {
            return;
        }

        if (_destinationQueue.Count > 0)
        {
            MoveToDestination(_destinationQueue[0]);
        }
        else
        {
            _errors.Capture(() => Idle?.Invoke(this));
        }
    }

    public IReadOnlyList<int> GetPressedFloors()
    {
        var pressed = new List<int>();
        for (var i = 0; i < _buttonStates.Length; i++)
        {
            if (_buttonStates[i])
            {
                pressed.Add(i);
            }
        }

        return pressed;
    }

    internal bool IsSuitableForTravelBetween(int fromFloor, int toFloor)
    {
        if (fromFloor > toFloor)
        {
            return GoingDownIndicator;
        }

        if (fromFloor < toFloor)
        {
            return GoingUpIndicator;
        }

        return true;
    }

    internal bool TryAddPassenger(Passenger passenger)
    {
        if (_passengers.Count >= MaxPassengerCount)
        {
            return false;
        }

        _passengers.Add(passenger);
        return true;
    }

    internal void RemovePassenger(Passenger passenger) => _passengers.Remove(passenger);

    internal void PressFloorButton(int floorNumber)
    {
        var clamped = Math.Clamp(floorNumber, 0, _floorCount - 1);
        if (_buttonStates[clamped])
        {
            return;
        }

        _buttonStates[clamped] = true;
        _errors.Capture(() => FloorButtonPressed?.Invoke(this, clamped));
    }

    internal void SetFloorPosition(int floorNumber)
    {
        CurrentFloor = floorNumber;
        PreviousTruncFutureFloorIfStopped = floorNumber;
        MoveTo(YPosOfFloor(floorNumber));
    }

    internal void Update(double dt)
    {
        if (_destinationDwellSeconds > 0.0)
        {
            _destinationDwellSeconds -= dt;
            if (_destinationDwellSeconds <= 0.0)
            {
                _destinationDwellSeconds = 0.0;
                CheckDestinationQueue();
            }
        }

        UpdateMovement(dt);
    }

    internal void BeginDwell(double seconds) => _destinationDwellSeconds = seconds;

    private void MoveToDestination(double floorNumber)
    {
        IsMoving = true;
        DestinationY = YPosOfFloor(floorNumber);
    }

    private void MoveTo(double newY)
    {
        Y = newY;
        HandleNewState();
    }

    private void UpdateMovement(double dt)
    {
        if (IsBusy)
        {
            return;
        }

        VelocityY = Math.Clamp(VelocityY, -MaxSpeed, MaxSpeed);
        MoveTo(Y + VelocityY * dt);

        var destinationDiff = DestinationY - Y;
        var directionSign = Math.Sign(destinationDiff);
        var velocitySign = Math.Sign(VelocityY);

        if (destinationDiff != 0.0)
        {
            if (directionSign == velocitySign)
            {
                var distanceNeededToStop = PhysicsConstants.DistanceNeededToAchieveSpeed(VelocityY, 0.0, Deceleration);
                if (distanceNeededToStop * 1.05 < -Math.Abs(destinationDiff))
                {
                    var requiredDeceleration =
                        PhysicsConstants.AccelerationNeededToAchieveChangeDistance(VelocityY, 0.0, destinationDiff);
                    var deceleration = Math.Min(Deceleration * 1.1, Math.Abs(requiredDeceleration));
                    VelocityY -= directionSign * deceleration * dt;
                }
                else
                {
                    var acceleration = Math.Min(Math.Abs(destinationDiff * 5), Acceleration);
                    VelocityY += directionSign * acceleration * dt;
                }
            }
            else if (velocitySign == 0)
            {
                var acceleration = Math.Min(Math.Abs(destinationDiff * 5), Acceleration);
                VelocityY += directionSign * acceleration * dt;
            }
            else
            {
                VelocityY -= velocitySign * Deceleration * dt;
                if (Math.Sign(VelocityY) != velocitySign)
                {
                    VelocityY = 0.0;
                }
            }
        }

        if (IsMoving && Math.Abs(destinationDiff) < 0.5 && Math.Abs(VelocityY) < 3)
        {
            Y = DestinationY;
            VelocityY = 0.0;
            IsMoving = false;
            HandleDestinationArrival();
        }
    }

    private void HandleDestinationArrival()
    {
        var arrivedAt = ExactCurrentFloor;
        var reachedQueuedFloor =
            _destinationQueue.Count > 0 && PhysicsConstants.EpsilonEquals(_destinationQueue[0], arrivedAt);
        if (reachedQueuedFloor)
        {
            _destinationQueue.RemoveAt(0);
        }

        // Matches the original: the queue is advanced (and the dwell started) before any
        // floor events fire, so player handlers already see the post-arrival state.
        if (reachedQueuedFloor && IsOnAFloor)
        {
            BeginDwell(PhysicsConstants.FloorDwellSeconds);
        }
        else
        {
            CheckDestinationQueue();
        }

        if (!IsOnAFloor)
        {
            return;
        }

        _buttonStates[CurrentFloor] = false;

        _errors.Capture(() => StoppedAtFloor?.Invoke(this, CurrentFloor));
        _errors.Capture(() => ExitAvailable?.Invoke(this, CurrentFloor));
        _errors.Capture(() => EntranceAvailable?.Invoke(this));
    }

    private void HandleNewState()
    {
        var currentFloor = RoundedCurrentFloor;
        if (currentFloor != CurrentFloor)
        {
            MoveCount++;
            CurrentFloor = currentFloor;
        }

        var futureTruncFloorIfStopped = (int)Math.Truncate(ExactFutureFloorIfStopped);
        if (futureTruncFloorIfStopped != PreviousTruncFutureFloorIfStopped)
        {
            var floorBeingPassed = (int)Math.Round(ExactFutureFloorIfStopped);
            if (DestinationFloor != floorBeingPassed && IsApproachingFloor(floorBeingPassed))
            {
                var direction = VelocityY > 0.0 ? ElevatorDirection.Down : ElevatorDirection.Up;
                _errors.Capture(() => PassingFloor?.Invoke(this, floorBeingPassed, direction));
            }
        }

        PreviousTruncFutureFloorIfStopped = futureTruncFloorIfStopped;
    }

    public double YPosOfFloor(double floorNumber) => ((_floorCount - 1) * _floorHeight) - (floorNumber * _floorHeight);

    public double ExactFloorOfYPos(double y) => (((_floorCount - 1) * _floorHeight) - y) / _floorHeight;

    public double ExactCurrentFloor => ExactFloorOfYPos(Y);

    public double DestinationFloor => ExactFloorOfYPos(DestinationY);

    public int RoundedCurrentFloor => (int)Math.Round(ExactCurrentFloor);

    public double ExactFutureFloorIfStopped
    {
        get
        {
            var distanceNeededToStop = PhysicsConstants.DistanceNeededToAchieveSpeed(VelocityY, 0.0, Deceleration);
            return ExactFloorOfYPos(Y - (Math.Sign(VelocityY) * distanceNeededToStop));
        }
    }

    public bool IsApproachingFloor(int floorNumber)
    {
        var floorYPos = YPosOfFloor(floorNumber);
        var elevatorToFloor = floorYPos - Y;
        return VelocityY != 0.0 && Math.Sign(VelocityY) == Math.Sign(elevatorToFloor);
    }

    public bool IsOnAFloor =>
        PhysicsConstants.EpsilonEquals(ExactCurrentFloor, RoundedCurrentFloor);

    public bool IsFull => _passengers.Count >= MaxPassengerCount;

    public bool IsEmpty => _passengers.Count == 0;
}
