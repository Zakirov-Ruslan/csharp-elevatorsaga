namespace CSharpElevatorSaga.Contracts;

/// <summary>
/// Direction an elevator is heading in, or <see cref="Stopped"/> when it stands still.
/// Mirrors the <c>"up"</c> / <c>"down"</c> / <c>"stopped"</c> strings of the original game.
/// </summary>
public enum ElevatorDirection
{
    Stopped = 0,
    Up = 1,
    Down = 2,
}
