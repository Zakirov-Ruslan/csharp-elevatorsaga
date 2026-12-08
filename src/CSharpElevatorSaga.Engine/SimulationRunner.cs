namespace CSharpElevatorSaga.Engine;

/// <summary>
/// Drives player code and the world together, mirroring the original
/// <c>createWorldController</c> loop: clamp dt, call user <c>Update</c>, then substep the world.
/// </summary>
public sealed class SimulationRunner
{
    private readonly ChallengeCondition _condition;
    private readonly ErrorSink _errors = new();
    private readonly SimulationWorld _world;
    private IElevatorController? _controller;
    private bool _initialized;
    private bool _firstUpdate = true;

    public SimulationRunner(LevelOptions options, ChallengeCondition condition, int? seed = null)
    {
        _condition = condition;
        _world = new SimulationWorld(options, _errors, seed);
    }

    public SimulationWorld World => _world;

    public bool IsPaused { get; private set; } = true;

    public double TimeScale { get; set; } = 1.0;

    public ChallengeStatus Status { get; private set; } = ChallengeStatus.Running;

    /// <summary>Error thrown by player code, if any. The simulation pauses when this is set.</summary>
    public Exception? UserCodeError => _errors.Error;

    public bool HasEnded => Status != ChallengeStatus.Running;

    public IReadOnlyList<IElevator> Elevators => _world.Elevators;

    public IReadOnlyList<IFloor> Floors => _world.Floors;

    /// <summary>Attaches the controller produced by the compiler. Resets the world.</summary>
    public void AttachController(IElevatorController controller)
    {
        _controller = controller;
        _initialized = false;
        _firstUpdate = true;
        Status = ChallengeStatus.Running;
        IsPaused = false;
    }

    /// <summary>Starts the challenge. Errors are reported through <see cref="UserCodeError"/>.</summary>
    public void Start()
    {
        if (_controller is null || _initialized)
        {
            return;
        }

        _errors.Capture(() =>
        {
            _controller.Init(_world.Elevators, _world.Floors);
            _world.Init();
        });

        _initialized = true;
        _firstUpdate = false;
        if (_errors.HasError)
        {
            IsPaused = true;
        }
    }

    public void Pause() => IsPaused = true;

    public void Resume()
    {
        if (HasEnded || _errors.HasError)
        {
            return;
        }

        IsPaused = false;
        Start();
    }

    /// <summary>
    /// Advances the simulation by <paramref name="dtSeconds"/> of real time, scaled by
    /// <see cref="TimeScale"/> and clamped the same way the original game does.
    /// </summary>
    public void Advance(double dtSeconds)
    {
        if (IsPaused || HasEnded || _controller is null)
        {
            return;
        }

        if (_firstUpdate)
        {
            Start();
            if (IsPaused)
            {
                return;
            }
        }

        var scaledDt = dtSeconds * TimeScale;
        scaledDt = Math.Min(scaledDt, PhysicsConstants.MaxStepSeconds * 3.0 * TimeScale);

        _errors.Capture(() => _controller.Update(scaledDt, _world.Elevators, _world.Floors));

        while (scaledDt > 0.0 && !_errors.HasError)
        {
            var step = Math.Min(PhysicsConstants.MaxStepSeconds, scaledDt);
            _world.Update(step);
            scaledDt -= step;
        }

        if (_errors.HasError)
        {
            IsPaused = true;
            return;
        }

        Status = _condition.Evaluate(_world);
        if (HasEnded)
        {
            IsPaused = true;
        }
    }
}
