namespace CSharpElevatorSaga.Wasm;

/// <summary>
/// Entry point of the .NET side. All members are invoked from the Web Worker that hosts
/// the runtime, so nothing in this assembly touches the DOM.
/// </summary>
internal static class Program
{
    private static int Main()
    {
        // The runtime is driven entirely through [JSExport] calls; no background loop is needed.
        return 0;
    }
}
