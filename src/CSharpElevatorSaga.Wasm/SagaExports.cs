using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Reflection;
using System.Runtime.InteropServices.JavaScript;
using System.Text.Json;
using CSharpElevatorSaga.Contracts;
using CSharpElevatorSaga.Compiler;
using CSharpElevatorSaga.Engine;

namespace CSharpElevatorSaga.Wasm;

/// <summary>
/// The complete JS-facing surface. Everything is a static, synchronous call so a frame costs
/// exactly one boundary crossing (<see cref="GetSimulationStateJson"/>).
/// </summary>
public static partial class SagaExports
{
    [DynamicallyAccessedMembers(DynamicallyAccessedMemberTypes.PublicMethods | DynamicallyAccessedMemberTypes.NonPublicMethods)]
    private static readonly Type ControllerBaseType = typeof(ElevatorControllerBase);

    private static readonly UserCodeCompiler Compiler = new();
    private static CompileResult? _lastCompile;
    private static SimulationRunner? _runner;
    private static double _timeScale = 1.0;

    /// <summary>Warm-up call: builds reference assemblies and JITs the compile path.</summary>
    [JSExport]
    public static string Initialize()
    {
        try
        {
            var contractBytes = UserCodeCompiler.LoadEmbeddedContractsImage();
            return Json.Write(w =>
            {
                w.WriteStartObject();
                w.WriteBoolean("ok", true);
                w.WriteNumber("contractsSize", contractBytes.Length);
                w.WriteEndObject();
            });
        }
        catch (Exception ex)
        {
            return ErrorJson(ex);
        }
    }

    /// <summary>Level list for the level picker.</summary>
    [JSExport]
    public static string GetLevelsJson()
    {
        try
        {
            return Json.Write(w =>
            {
                w.WriteStartArray();
                foreach (var level in LevelCatalog.All)
                {
                    w.WriteStartObject();
                    w.WriteNumber("number", level.Number);
                    w.WriteString("condition", level.Condition.Description);
                    w.WriteNumber("floors", level.Options.FloorCount);
                    w.WriteNumber("elevators", level.Options.ElevatorCount);
                    w.WriteNumber("spawnRate", level.Options.SpawnRate);
                    w.WriteStartArray("capacities");
                    if (level.Options.ElevatorCapacities.Count == 0)
                    {
                        w.WriteNumberValue(4);
                    }
                    else
                    {
                        foreach (var capacity in level.Options.ElevatorCapacities)
                        {
                            w.WriteNumberValue(capacity);
                        }
                    }

                    w.WriteEndArray();
                    w.WriteEndObject();
                }

                w.WriteEndArray();
            });
        }
        catch (Exception ex)
        {
            return ErrorJson(ex);
        }
    }

    /// <summary>
    /// Compiles player code and keeps the assembly for the next <see cref="StartLevel"/>.
    /// Returns diagnostics shaped for Monaco markers.
    /// </summary>
    [JSExport]
    public static string CompileUserCode(string code)
    {
        try
        {
            _lastCompile = Compiler.Compile(code ?? string.Empty);
            return Json.Write(w =>
            {
                w.WriteStartObject();
                w.WriteBoolean("success", _lastCompile.Success);
                w.WriteString("controllerType", _lastCompile.ControllerTypeName);
                w.WriteNumber("elapsedMs", _lastCompile.ElapsedMilliseconds);
                w.WriteBoolean("fromCache", _lastCompile.FromCache);
                w.WriteStartArray("diagnostics");
                foreach (var diagnostic in _lastCompile.Diagnostics)
                {
                    w.WriteStartObject();
                    w.WriteString("id", diagnostic.Id);
                    w.WriteString("severity", diagnostic.Severity);
                    w.WriteString("message", diagnostic.Message);
                    w.WriteNumber("line", diagnostic.Line);
                    w.WriteNumber("column", diagnostic.Column);
                    w.WriteNumber("endLine", diagnostic.EndLine);
                    w.WriteNumber("endColumn", diagnostic.EndColumn);
                    w.WriteEndObject();
                }

                w.WriteEndArray();
                w.WriteEndObject();
            });
        }
        catch (Exception ex)
        {
            return Json.Write(w =>
            {
                w.WriteStartObject();
                w.WriteBoolean("success", false);
                w.WriteString("exception", ex.ToString());
                w.WriteEndObject();
            });
        }
    }

    /// <summary>
    /// Instantiates the previously compiled controller and starts the given level.
    /// Returns the first state payload, so the caller can render immediately.
    /// </summary>
    [JSExport]
    public static string StartLevel(int levelNumber, int seed)
    {
        try
        {
            if (_lastCompile is not { Success: true, AssemblyImage: not null })
            {
                return Json.Write(w =>
                {
                    w.WriteStartObject();
                    w.WriteBoolean("started", false);
                    w.WriteString("reason", "No successfully compiled code. Compile first.");
                    w.WriteEndObject();
                });
            }

            var level = LevelCatalog.Get(levelNumber);
            var assembly = Assembly.Load(_lastCompile.AssemblyImage);
            var type = FindControllerType(assembly, _lastCompile.ControllerTypeName);
            if (type is null)
            {
                return Json.Write(w =>
                {
                    w.WriteStartObject();
                    w.WriteBoolean("started", false);
                    w.WriteString("reason", "Compiled assembly does not contain a usable controller type.");
                    w.WriteEndObject();
                });
            }

            var controller = Activator.CreateInstance(type) as IElevatorController;
            if (controller is null)
            {
                return Json.Write(w =>
                {
                    w.WriteStartObject();
                    w.WriteBoolean("started", false);
                    w.WriteString("reason", "Controller type could not be constructed. It needs a public parameterless constructor.");
                    w.WriteEndObject();
                });
            }

            _runner = new SimulationRunner(level.Options, level.Condition, seed)
            {
                TimeScale = _timeScale,
            };
            _runner.AttachController(controller);

            return Json.Write(w =>
            {
                w.WriteStartObject();
                w.WriteBoolean("started", true);
                w.WriteNumber("level", level.Number);
                w.WriteString("condition", level.Condition.Description);
                w.WriteEndObject();
            });
        }
        catch (Exception ex)
        {
            return ErrorJson(ex);
        }
    }

    /// <summary>
    /// Initial layout of a level, in the same shape as a simulation frame, so the stage can be
    /// drawn before anything is compiled or started. Never touches <see cref="_runner"/> and
    /// never advances the world.
    /// </summary>
    [JSExport]
    public static string PreviewLevel(int levelNumber)
    {
        try
        {
            var level = LevelCatalog.Get(levelNumber);
            var preview = new SimulationRunner(level.Options, level.Condition);
            return SimulationStateWriter.WriteJson(preview);
        }
        catch (Exception ex)
        {
            return EmptyStateJson(ex.ToString());
        }
    }

    /// <summary>
    /// The per-frame call: advances the simulation by <paramref name="dtSeconds"/> and returns
    /// the whole world state as one JSON document.
    /// </summary>
    [JSExport]
    public static string GetSimulationStateJson(double dtSeconds)
    {
        if (_runner is null)
        {
            return EmptyStateJson("No simulation is running.");
        }

        try
        {
            _runner.Advance(dtSeconds);
            return SimulationStateWriter.WriteJson(_runner);
        }
        catch (Exception ex)
        {
            return EmptyStateJson(ex.ToString());
        }
    }

    /// <summary>Snapshot without advancing, used when the game is paused.</summary>
    [JSExport]
    public static string GetSimulationStateSnapshotJson()
    {
        return _runner is null ? EmptyStateJson("No simulation is running.") : SimulationStateWriter.WriteJson(_runner);
    }

    [JSExport]
    public static void SetPaused(bool paused)
    {
        if (_runner is null)
        {
            return;
        }

        if (paused)
        {
            _runner.Pause();
        }
        else
        {
            _runner.Resume();
        }
    }

    [JSExport]
    public static void SetTimeScale(double timeScale)
    {
        _timeScale = Math.Clamp(timeScale, 0.1, 40.0);
        if (_runner is not null)
        {
            _runner.TimeScale = _timeScale;
        }
    }

    [JSExport]
    public static void StopSimulation()
    {
        _runner = null;
    }

    /// <summary>
    /// Overridable members of <see cref="ElevatorControllerBase"/> for the editor's
    /// "generate override" menu. Generated from the Contracts assembly so it cannot drift.
    /// </summary>
    [JSExport]
    public static string GetOverrideSnippetsJson()
    {
        try
        {
            var snippets = BuildOverrideSnippets();
            return Json.Write(w =>
            {
                w.WriteStartArray();
                foreach (var snippet in snippets)
                {
                    w.WriteStartObject();
                    w.WriteString("name", snippet.Name);
                    w.WriteString("signature", snippet.Signature);
                    w.WriteString("text", snippet.Text);
                    w.WriteEndObject();
                }

                w.WriteEndArray();
            });
        }
        catch (Exception ex)
        {
            return ErrorJson(ex);
        }
    }

    /// <summary>
    /// API surface for editor autocomplete. Reflected from the Contracts assembly so hints
    /// cannot drift from what player code can call. Loaded once at boot, not per keystroke.
    /// </summary>
    [JSExport]
    public static string GetApiMetadataJson()
    {
        try
        {
            return Json.Write(w =>
            {
                w.WriteStartObject();
                w.WriteStartArray("types");
                WriteApiType(w, typeof(IElevator));
                WriteApiType(w, typeof(IFloor));
                WriteApiType(w, typeof(IPassenger));
                WriteApiType(w, typeof(ElevatorControllerBase));
                w.WriteEndArray();

                w.WriteStartArray("enums");
                w.WriteStartObject();
                w.WriteString("name", nameof(ElevatorDirection));
                if (ApiDocumentation.TypeSummary(typeof(ElevatorDirection)) is { Length: > 0 } enumSummary)
                {
                    w.WriteString("summary", enumSummary);
                }

                w.WriteStartArray("values");
                foreach (var value in Enum.GetNames(typeof(ElevatorDirection)))
                {
                    w.WriteStringValue(value);
                }

                w.WriteEndArray();
                w.WriteEndObject();
                w.WriteEndArray();
                w.WriteEndObject();
            });
        }
        catch (Exception ex)
        {
            return ErrorJson(ex);
        }
    }

    private static readonly Type[] ApiSurfaceTypes =
    {
        typeof(IElevator),
        typeof(IFloor),
        typeof(IPassenger),
        typeof(ElevatorControllerBase),
    };

    private static void WriteApiType(
        Utf8JsonWriter writer,
        [DynamicallyAccessedMembers(DynamicallyAccessedMemberTypes.All)]
        Type type)
    {
        writer.WriteStartObject();
        writer.WriteString("name", type.Name);
        writer.WriteString("kind", type.IsInterface ? "interface" : "class");
        if (ApiDocumentation.TypeSummary(type) is { Length: > 0 } summary)
        {
            writer.WriteString("summary", summary);
        }

        writer.WriteStartArray("members");

        var members = type
            .GetMembers(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)
            .Where(member => member.DeclaringType == type)
            .Where(member => member is PropertyInfo or MethodInfo or EventInfo)
            .OrderBy(MemberKindOrder)
            .ThenBy(member => member.Name, StringComparer.Ordinal);

        foreach (var member in members)
        {
            switch (member)
            {
                case PropertyInfo property:
                    WriteProperty(writer, type, property);
                    break;
                case EventInfo @event:
                    WriteEvent(writer, type, @event);
                    break;
                case MethodInfo method when !method.IsSpecialName:
                    WriteMethod(writer, type, method);
                    break;
            }
        }

        writer.WriteEndArray();
        writer.WriteEndObject();
    }

    private static int MemberKindOrder(MemberInfo member) => member switch
    {
        PropertyInfo => 0,
        EventInfo => 1,
        _ => 2,
    };

    private static void WriteProperty(
        Utf8JsonWriter writer,
        [DynamicallyAccessedMembers(DynamicallyAccessedMemberTypes.Interfaces)] Type owner,
        PropertyInfo property)
    {
        writer.WriteStartObject();
        writer.WriteString("name", property.Name);
        writer.WriteString("kind", "property");
        writer.WriteString("type", FormatType(property.PropertyType));

        var accessors =
            (property.GetGetMethod(nonPublic: true) is not null ? " get;" : string.Empty) +
            (property.GetSetMethod(nonPublic: true) is not null ? " set;" : string.Empty);
        writer.WriteString("signature", $"{FormatType(property.PropertyType)} {property.Name} {{{accessors} }}");
        WriteSummary(writer, ApiDocumentation.Member(owner, property.Name));
        writer.WriteEndObject();
    }

    private static void WriteEvent(
        Utf8JsonWriter writer,
        [DynamicallyAccessedMembers(DynamicallyAccessedMemberTypes.Interfaces)] Type owner,
        EventInfo @event)
    {
        var handlerType = @event.EventHandlerType is { } type ? FormatType(type) : "object";
        writer.WriteStartObject();
        writer.WriteString("name", @event.Name);
        writer.WriteString("kind", "event");
        writer.WriteString("type", handlerType);
        writer.WriteString("signature", $"event {handlerType} {@event.Name}");
        WriteSummary(writer, ApiDocumentation.Member(owner, @event.Name));
        writer.WriteEndObject();
    }

    private static void WriteMethod(
        Utf8JsonWriter writer,
        [DynamicallyAccessedMembers(DynamicallyAccessedMemberTypes.Interfaces)] Type owner,
        MethodInfo method)
    {
        var parameters = method.GetParameters();
        var parameterList = string.Join(", ", parameters.Select(FormatParameter));
        var documentation = ApiDocumentation.Member(owner, method.Name);

        writer.WriteStartObject();
        writer.WriteString("name", method.Name);
        writer.WriteString("kind", "method");
        writer.WriteString("type", FormatType(method.ReturnType));
        writer.WriteString("signature", $"{FormatType(method.ReturnType)} {method.Name}({parameterList})");
        WriteSummary(writer, documentation);
        writer.WriteStartArray("parameters");
        foreach (var parameter in parameters)
        {
            writer.WriteStartObject();
            writer.WriteString("name", parameter.Name);
            writer.WriteString("type", FormatType(parameter.ParameterType));
            if (FormatDefaultValue(parameter) is { } defaultValue)
            {
                writer.WriteString("default", defaultValue);
            }

            if (parameter.Name is { } parameterName &&
                documentation is not null &&
                documentation.Parameters.TryGetValue(parameterName, out var description))
            {
                writer.WriteString("description", description);
            }

            writer.WriteEndObject();
        }

        writer.WriteEndArray();
        writer.WriteEndObject();
    }

    private static void WriteSummary(Utf8JsonWriter writer, MemberDocumentation? documentation)
    {
        if (documentation is { Summary.Length: > 0 })
        {
            writer.WriteString("summary", documentation.Summary);
        }
    }

    private static string FormatParameter(ParameterInfo parameter)
    {
        var text = $"{FormatType(parameter.ParameterType)} {parameter.Name}";
        return FormatDefaultValue(parameter) is { } defaultValue ? $"{text} = {defaultValue}" : text;
    }

    private static string? FormatDefaultValue(ParameterInfo parameter)
    {
        if (!parameter.HasDefaultValue)
        {
            return null;
        }

        return parameter.DefaultValue switch
        {
            null => "null",
            bool value => value ? "true" : "false",
            string value => $"\"{value}\"",
            _ => Convert.ToString(parameter.DefaultValue, CultureInfo.InvariantCulture) ?? "null",
        };
    }

    private static IEnumerable<OverrideSnippet> BuildOverrideSnippets()
    {
        foreach (var method in ControllerBaseType.GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic))
        {
            if (!method.IsVirtual || method.IsFinal || method.DeclaringType != ControllerBaseType)
            {
                continue;
            }

            if (method.IsSpecialName)
            {
                continue;
            }

            var accessibility = method.IsPublic ? "public" : "protected";
            var parameters = method.GetParameters();
            var parameterList = string.Join(", ", parameters.Select(p => $"{FormatType(p.ParameterType)} {p.Name}"));
            var signature = $"{accessibility} override {FormatType(method.ReturnType)} {method.Name}({parameterList})";

            var body = method.Name is "Init"
                ? "\n    base.Init(elevators, floors);\n"
                : "\n\n";

            var text = $"{signature}\n{{{body}}}";

            yield return new OverrideSnippet(method.Name, signature, text);
        }
    }

    private static string FormatType(Type type)
    {
        if (TypeAliases.TryGetValue(type, out var alias))
        {
            return alias;
        }

        if (type.IsArray)
        {
            return FormatType(type.GetElementType()!) + "[]";
        }

        if (!type.IsGenericType)
        {
            return type.Name;
        }

        var name = type.Name[..type.Name.IndexOf('`')];
        var arguments = string.Join(", ", type.GetGenericArguments().Select(FormatType));
        return $"{name}<{arguments}>";
    }

    private static readonly Dictionary<Type, string> TypeAliases = new()
    {
        [typeof(void)] = "void",
        [typeof(bool)] = "bool",
        [typeof(int)] = "int",
        [typeof(long)] = "long",
        [typeof(double)] = "double",
        [typeof(float)] = "float",
        [typeof(string)] = "string",
        [typeof(object)] = "object",
    };

    private static Type? FindControllerType(Assembly assembly, string? preferredTypeName)
    {
        if (!string.IsNullOrEmpty(preferredTypeName))
        {
            var preferred = assembly.GetType(preferredTypeName);
            if (preferred is not null && typeof(IElevatorController).IsAssignableFrom(preferred))
            {
                return preferred;
            }
        }

        Type[] types;
        try
        {
            types = assembly.GetTypes();
        }
        catch (ReflectionTypeLoadException ex)
        {
            types = ex.Types.Where(t => t is not null).Cast<Type>().ToArray();
        }

        return types.FirstOrDefault(t =>
            t is { IsClass: true, IsAbstract: false } && typeof(IElevatorController).IsAssignableFrom(t));
    }

    private static string ErrorJson(Exception exception) => Json.Write(w =>
    {
        w.WriteStartObject();
        w.WriteBoolean("ok", false);
        w.WriteString("exception", exception.ToString());
        w.WriteEndObject();
    });

    private static string EmptyStateJson(string reason) => Json.Write(w =>
    {
        w.WriteStartObject();
        w.WriteString("challenge", "running");
        w.WriteBoolean("paused", true);
        w.WriteString("error", reason);
        w.WriteStartArray("floors");
        w.WriteEndArray();
        w.WriteStartArray("elevators");
        w.WriteEndArray();
        w.WriteEndObject();
    });

    private readonly record struct OverrideSnippet(string Name, string Signature, string Text);
}

