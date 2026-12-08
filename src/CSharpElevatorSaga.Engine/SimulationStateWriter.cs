using System.Buffers;
using System.Text;
using System.Text.Json;

namespace CSharpElevatorSaga.Engine;

/// <summary>
/// Serializes the whole simulation state into a single compact JSON payload.
/// This is the "batched state push" payload: the browser calls it once per frame and
/// renders everything from the result, instead of crossing the JS boundary per entity.
/// </summary>
public static class SimulationStateWriter
{
    /// <summary>Writes the state as a UTF-8 JSON string.</summary>
    public static string WriteJson(SimulationRunner runner)
    {
        var buffer = new ArrayBufferWriter<byte>(1024);
        Write(runner, buffer);
        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    /// <summary>Writes the state as raw UTF-8 bytes.</summary>
    public static byte[] WriteUtf8(SimulationRunner runner)
    {
        var buffer = new ArrayBufferWriter<byte>(1024);
        Write(runner, buffer);
        return buffer.WrittenSpan.ToArray();
    }

    private static void Write(SimulationRunner runner, IBufferWriter<byte> buffer)
    {
        var world = runner.World;

        using var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { SkipValidation = true });
        writer.WriteStartObject();

        writer.WriteNumber("elapsed", Math.Round(world.ElapsedTime, 3));
        writer.WriteNumber("transported", world.TransportedCount);
        writer.WriteNumber("transportedPerSec", Math.Round(world.TransportedPerSecond, 3));
        writer.WriteNumber("maxWait", Math.Round(world.MaxWaitTime, 3));
        writer.WriteNumber("avgWait", Math.Round(world.AverageWaitTime, 3));
        writer.WriteNumber("moves", world.MoveCount);
        writer.WriteBoolean("paused", runner.IsPaused);
        writer.WriteNumber("timeScale", runner.TimeScale);
        writer.WriteString("challenge", StringEnum(runner.Status));

        if (runner.UserCodeError is { } error)
        {
            writer.WriteString("error", error.GetType().Name + ": " + error.Message);
        }

        writer.WriteStartArray("floors");
        foreach (var floor in world.Floors)
        {
            writer.WriteStartObject();
            writer.WriteNumber("level", floor.FloorNumber);
            writer.WriteNumber("y", floor.YPosition);
            writer.WriteBoolean("up", floor.IsUpButtonPressed);
            writer.WriteBoolean("down", floor.IsDownButtonPressed);
            writer.WriteStartArray("waiting");
            foreach (var passenger in floor.Waiting)
            {
                writer.WriteStartObject();
                writer.WriteNumber("id", passenger.Id);
                writer.WriteNumber("dest", passenger.DestinationFloor);
                writer.WriteNumber("weight", Math.Round(passenger.Weight, 0));
                writer.WriteString("type", passenger.DisplayType);
                writer.WriteEndObject();
            }

            writer.WriteEndArray();
            writer.WriteEndObject();
        }

        writer.WriteEndArray();

        writer.WriteStartArray("elevators");
        foreach (var elevator in world.Elevators)
        {
            writer.WriteStartObject();
            writer.WriteNumber("index", elevator.Index);
            writer.WriteNumber("x", Math.Round(elevator.XPosition, 2));
            writer.WriteNumber("y", Math.Round(elevator.Y, 3));
            writer.WriteNumber("width", elevator.Width);
            writer.WriteNumber("floor", elevator.CurrentFloor);
            writer.WriteString("direction", StringEnum(elevator.DestinationDirection));
            writer.WriteBoolean("goingUp", elevator.GoingUpIndicator);
            writer.WriteBoolean("goingDown", elevator.GoingDownIndicator);
            writer.WriteNumber("loadFactor", Math.Round(elevator.LoadFactor, 3));
            writer.WriteNumber("maxPassengers", elevator.MaxPassengerCount);
            writer.WriteNumber("velocity", Math.Round(elevator.VelocityY, 3));

            writer.WriteStartArray("pressed");
            foreach (var pressed in elevator.GetPressedFloors())
            {
                writer.WriteNumberValue(pressed);
            }

            writer.WriteEndArray();

            writer.WriteStartArray("queue");
            foreach (var queued in elevator.DestinationQueue)
            {
                writer.WriteNumberValue(queued);
            }

            writer.WriteEndArray();

            writer.WriteStartArray("passengers");
            foreach (var passenger in elevator.PassengerList)
            {
                writer.WriteStartObject();
                writer.WriteNumber("id", passenger.Id);
                writer.WriteNumber("dest", passenger.DestinationFloor);
                writer.WriteNumber("weight", Math.Round(passenger.Weight, 0));
                writer.WriteString("type", passenger.DisplayType);
                writer.WriteEndObject();
            }

            writer.WriteEndArray();
            writer.WriteEndObject();
        }

        writer.WriteEndArray();

        writer.WriteEndObject();
    }

    private static string StringEnum(ChallengeStatus status) => status switch
    {
        ChallengeStatus.Succeeded => "succeeded",
        ChallengeStatus.Failed => "failed",
        _ => "running",
    };

    private static string StringEnum(ElevatorDirection direction) => direction switch
    {
        ElevatorDirection.Up => "up",
        ElevatorDirection.Down => "down",
        _ => "stopped",
    };
}
