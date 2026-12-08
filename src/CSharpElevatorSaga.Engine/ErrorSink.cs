namespace CSharpElevatorSaga.Engine;

/// <summary>
/// Collects exceptions thrown by player code so the simulation can pause instead of crashing.
/// </summary>
internal sealed class ErrorSink
{
    public Exception? Error { get; private set; }

    public bool HasError => Error is not null;

    public void Capture(Exception exception) => Error ??= exception;

    public void Capture(Action action)
    {
        if (HasError)
        {
            return;
        }

        try
        {
            action();
        }
        catch (Exception exception)
        {
            Error = exception;
        }
    }
}
