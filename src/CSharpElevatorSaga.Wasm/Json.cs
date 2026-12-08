using System.Buffers;
using System.Text.Json;
using System.Text;

namespace CSharpElevatorSaga.Wasm;

/// <summary>
/// Minimal JSON writer helpers. Hand-writing payloads avoids reflection based
/// serialization, which is disabled by default in the WebAssembly runtime.
/// </summary>
internal static class Json
{
    public static string Write(Action<Utf8JsonWriter> write)
    {
        var buffer = new ArrayBufferWriter<byte>(256);
        using (var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { SkipValidation = true }))
        {
            write(writer);
        }

        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }
}

